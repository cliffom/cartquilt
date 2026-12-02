#import <WebKit/WebKit.h>
#import "reload_darwin.h"
#include <string.h>

static unsigned settlements;

static void require(BOOL condition, const char *message) {
    if (!condition) {
        fprintf(stderr, "%s\n", message);
        exit(1);
    }
}

void cartquiltReloadSettled(uintptr_t result) {
    require(result == 1 && ++settlements == 1, "unexpected or duplicate settlement");
}

static void waitFor(BOOL (^ready)(void), const char *message) {
    NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:10];
    while (!ready() && deadline.timeIntervalSinceNow > 0) {
        [[NSRunLoop mainRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.01]];
    }
    require(ready(), message);
}

@interface TestHost : NSObject <WKNavigationDelegate, WKURLSchemeHandler>
@property(retain) WKWebView *webView;
@property(retain) id<WKURLSchemeTask> pending;
@property(retain) WKNavigation *finished;
@end

@implementation TestHost
- (void)webView:(WKWebView *)view startURLSchemeTask:(id<WKURLSchemeTask>)task {
    self.pending = task;
}

- (void)webView:(WKWebView *)view stopURLSchemeTask:(id<WKURLSchemeTask>)task {
    if (self.pending == task) self.pending = nil;
}

- (void)webView:(WKWebView *)view didFinishNavigation:(WKNavigation *)navigation {
    self.finished = navigation;
}

- (void)sendPage {
    id<WKURLSchemeTask> task = self.pending;
    NSHTTPURLResponse *response = [[[NSHTTPURLResponse alloc] initWithURL:task.request.URL
        statusCode:200 HTTPVersion:@"HTTP/1.1" headerFields:@{@"Content-Type": @"text/html"}] autorelease];
    [task didReceiveResponse:response];
    [task didReceiveData:[@"<html>Picker</html>" dataUsingEncoding:NSUTF8StringEncoding]];
    [task didFinish];
    self.pending = nil;
}
@end

int main(int argc, char **argv) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        TestHost *host = [TestHost new];
        WKWebViewConfiguration *config = [WKWebViewConfiguration new];
        config.websiteDataStore = [WKWebsiteDataStore nonPersistentDataStore];
        [config setURLSchemeHandler:host forURLScheme:@"wails"];
        WKWebView *view = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 0, 100, 100) configuration:config];
        host.webView = view;
        view.navigationDelegate = host;
        NSURLRequest *initial = [NSURLRequest requestWithURL:[NSURL URLWithString:@"wails://localhost/"]];
        WKNavigation *picker = [view loadRequest:initial];
        waitFor(^BOOL{ return host.pending != nil; }, "initial request never started");
        [host sendPage];
        waitFor(^BOOL{ return host.finished == picker; }, "initial document never finished");

        // In the before-start case both requests are issued in one run-loop turn.
        // WebKit can silently drop the first navigation in this ordering.
        startWebViewReload(host, strcmp(argv[1], "force-reload") == 0, 1);
        if (strcmp(argv[2], "after-start") == 0 || strcmp(argv[2], "cancel-replacement") == 0) {
            waitFor(^BOOL{ return host.pending != nil; }, "reload request never started");
        }
        NSURLRequest *next = [NSURLRequest requestWithURL:[NSURL URLWithString:@"wails://localhost/project"]];
        WKNavigation *replacement = [view loadRequest:next];
        if (strcmp(argv[2], "cancel-before-start") == 0) {
            [view stopLoading];
        } else {
            waitFor(^BOOL{ return [host.pending.request.URL.path isEqualToString:@"/project"]; },
                    "replacement request never started");
            if (strcmp(argv[2], "before-start") == 0) {
                // A slow but active replacement must outlive the idle fallback.
                [[NSRunLoop mainRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:2.5]];
            }
            require(settlements == 0 && view.navigationDelegate != host, "guard released before replacement committed");
            // Late callbacks for the prior document must not unlock the picker.
            id<WKNavigationDelegate> observer = view.navigationDelegate;
            [observer webView:view didCommitNavigation:picker];
            [observer webView:view didFinishNavigation:picker];
            require(settlements == 0, "an older navigation released the guard");

            if (strcmp(argv[2], "cancel-replacement") == 0) {
                [view stopLoading];
            } else {
                [host sendPage];
                waitFor(^BOOL{ return host.finished == replacement; }, "replacement finish was not forwarded");
            }
        }
        waitFor(^BOOL{ return settlements == 1; }, "replacement left reload guard active");
        require(view.navigationDelegate == host, "original delegate was not restored");
    }
    return 0;
}
