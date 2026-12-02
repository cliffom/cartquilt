#import <WebKit/WebKit.h>
#import "_cgo_export.h"

// The native Wails window exposes its WKWebView through this getter.
@protocol CartquiltWebViewHost
@property(readonly) WKWebView *webView;
@end

// Wails forwards successful navigations as events without WKNavigation IDs.
// Observe the specific reload, forwarding the window's usual delegate calls.
@interface CartquiltReload : NSObject <WKNavigationDelegate>
@property(retain) id<WKNavigationDelegate> original;
@property(retain) WKNavigation *navigation;
@property(assign) uintptr_t result;
@end

@implementation CartquiltReload
- (BOOL)respondsToSelector:(SEL)selector {
    return [super respondsToSelector:selector] || [self.original respondsToSelector:selector];
}

- (id)forwardingTargetForSelector:(SEL)selector {
    return self.original;
}

- (void)settleIn:(WKWebView *)view {
    if (!self.result) return;
    uintptr_t result = self.result;
    self.result = 0;
    view.navigationDelegate = self.original;
    cartquiltReloadSettled(result);
    // WKWebView only holds its delegate weakly. Balance the ownership taken
    // in startWebViewReload after the current delegate callback returns.
    [self autorelease];
}

- (void)webView:(WKWebView *)view didCommitNavigation:(WKNavigation *)navigation {
    if ([self.original respondsToSelector:_cmd])
        [self.original webView:view didCommitNavigation:navigation];
    if (navigation == self.navigation) [self settleIn:view];
}

- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if ([self.original respondsToSelector:_cmd])
        [self.original webView:view didFailProvisionalNavigation:navigation withError:error];
    if (navigation == self.navigation) [self settleIn:view];
}

- (void)webViewWebContentProcessDidTerminate:(WKWebView *)view {
    [self settleIn:view];
    if ([self.original respondsToSelector:_cmd])
        [self.original webViewWebContentProcessDidTerminate:view];
}

- (void)dealloc {
    [_navigation release];
    [_original release];
    [super dealloc];
}
@end

void startWebViewReload(void *window, bool force, uintptr_t result) {
    NSObject<CartquiltWebViewHost> *host = (NSObject<CartquiltWebViewHost> *)window;
    WKWebView *view = [host respondsToSelector:@selector(webView)] ? host.webView : nil;
    if (!view) {
        cartquiltReloadSettled(result);
        return;
    }

    CartquiltReload *observer = [[CartquiltReload alloc] init];
    observer.result = result;
    observer.original = view.navigationDelegate;
    view.navigationDelegate = observer;
    observer.navigation = force ? [view reloadFromOrigin] : [view reload];
    if (!observer.navigation) [observer settleIn:view];
}
