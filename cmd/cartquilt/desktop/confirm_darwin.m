#import <Cocoa/Cocoa.h>
#import "_cgo_export.h"

void showDiscardSheet(void *window, bool quitting, uintptr_t result) {
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = quitting ? @"Quit Cartquilt?" : @"Reload Cartquilt?";
    alert.informativeText = @"Unsaved changes or pending saves may be lost.";
    NSButton *keep = [alert addButtonWithTitle:@"Keep Editing"];
    [alert addButtonWithTitle:quitting ? @"Discard and Quit" : @"Discard and Reload"];

    // Keep the default Return action. NSButton has only one key equivalent,
    // so route Escape to that same button only while this sheet is active.
    id monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
        if (event.window == alert.window && [event.charactersIgnoringModifiers isEqualToString:@"\033"]) {
            [keep performClick:nil];
            return nil;
        }
        return event;
    }];
    [alert beginSheetModalForWindow:(NSWindow *)window completionHandler:^(NSModalResponse response) {
        [NSEvent removeMonitor:monitor];
        cartquiltDiscardResult(result, response == NSAlertSecondButtonReturn);
    }];
    [alert release];
}
