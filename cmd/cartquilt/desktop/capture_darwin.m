#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#include <stdint.h>
#include <limits.h>

extern void completeCartquiltCapture(uintptr_t request, void *data, int length);

static WKWebView *findCaptureWebView(NSView *view) {
    if ([view isKindOfClass:[WKWebView class]]) {
        return (WKWebView *)view;
    }
    for (NSView *child in view.subviews) {
        WKWebView *match = findCaptureWebView(child);
        if (match) {
            return match;
        }
    }
    return nil;
}

void captureCartquiltCanvas(void *native, double x, double y, double width, double height, uintptr_t request) {
    NSWindow *window = (__bridge NSWindow *)native;
    WKWebView *view = findCaptureWebView(window.contentView);
    if (!window.isVisible || window.isMiniaturized || !view || ![view.URL.scheme isEqualToString:@"wails"] ||
        ![view.URL.host isEqualToString:@"localhost"]) {
        completeCartquiltCapture(request, NULL, 0);
        return;
    }
    WKSnapshotConfiguration *config = [WKSnapshotConfiguration new];
    config.rect = NSIntersectionRect(view.bounds, NSMakeRect(x, y, width, height));
    config.afterScreenUpdates = YES;
    if (NSIsEmptyRect(config.rect)) {
        completeCartquiltCapture(request, NULL, 0);
    } else {
        [view takeSnapshotWithConfiguration:config completionHandler:^(NSImage *image, NSError *error) {
            NSData *tiff = error ? nil : image.TIFFRepresentation;
            NSBitmapImageRep *bitmap = tiff ? [NSBitmapImageRep imageRepWithData:tiff] : nil;
            NSData *png = [bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            completeCartquiltCapture(request, (void *)png.bytes, png.length <= INT_MAX ? (int)png.length : 0);
        }];
    }
#if !__has_feature(objc_arc)
    [config release];
#endif
}
