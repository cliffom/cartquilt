#import <WebKit/WebKit.h>
#import "reload_darwin.h"

// The native Wails window exposes its WKWebView through this getter.
@protocol CartquiltWebViewHost
@property(readonly) WKWebView *webView;
@end

// Wails forwards successful navigations as events without WKNavigation IDs.
// Follow the reload or its replacement, forwarding the usual delegate calls.
@interface CartquiltReload : NSObject <WKNavigationDelegate>
@property(retain) id<WKNavigationDelegate> original;
@property(retain) WKNavigation *navigation;
@property(assign) uintptr_t result;
@property(assign) NSUInteger loadingGeneration;
@end

static char loadingContext;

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
    [view removeObserver:self forKeyPath:@"loading" context:&loadingContext];
    view.navigationDelegate = self.original;
    cartquiltReloadSettled(result);
    // WKWebView only holds its delegate weakly. Balance the ownership taken
    // in startWebViewReload after the current delegate callback returns.
    [self autorelease];
}

// WebKit can silently drop both loads if the replacement is stopped before
// either provisional start. It can also report a transient idle state between
// two policy decisions. Allow that handoff, then explicitly stop any queued
// load before reopening the picker. A loading view has no timeout.
- (void)observeValueForKeyPath:(NSString *)keyPath ofObject:(id)object
                        change:(NSDictionary *)change context:(void *)context {
    if (context != &loadingContext) {
        [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
        return;
    }
    WKWebView *view = object;
    NSUInteger generation = ++self.loadingGeneration;
    if (!view.loading) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            if (!self.result || view.loading || generation != self.loadingGeneration) return;
            [view stopLoading];
            [self settleIn:view];
        });
    }
}

// Provisional starts identify the current main-frame navigation. If the
// requested reload was superseded, follow the replacement through commit,
// even if its subresources keep loading. Older terminal callbacks cannot win.
- (void)webView:(WKWebView *)view didStartProvisionalNavigation:(WKNavigation *)navigation {
    self.loadingGeneration++;
    self.navigation = navigation;
    if ([self.original respondsToSelector:_cmd])
        [self.original webView:view didStartProvisionalNavigation:navigation];
}

- (void)webView:(WKWebView *)view didCommitNavigation:(WKNavigation *)navigation {
    if ([self.original respondsToSelector:_cmd])
        [self.original webView:view didCommitNavigation:navigation];
    if (navigation && navigation == self.navigation) [self settleIn:view];
}

- (void)webView:(WKWebView *)view didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error {
    if ([self.original respondsToSelector:_cmd])
        [self.original webView:view didFailProvisionalNavigation:navigation withError:error];
    if (navigation && navigation == self.navigation) {
        self.navigation = nil;
        // Cancellation can precede the successor's start, even during a
        // transient idle interval. Let the successor or the idle check settle it.
        BOOL cancelled = [error.domain isEqualToString:NSURLErrorDomain] && error.code == NSURLErrorCancelled;
        if (!view.loading && !cancelled) [self settleIn:view];
    }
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
    [view addObserver:observer forKeyPath:@"loading" options:0 context:&loadingContext];
    observer.navigation = force ? [view reloadFromOrigin] : [view reload];
    if (!observer.navigation) [observer settleIn:view];
}
