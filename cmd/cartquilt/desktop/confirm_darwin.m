#import <Cocoa/Cocoa.h>
#import "_cgo_export.h"

void showDiscardSheet(void *window, bool quitting, bool restarting, uintptr_t result) {
    NSAlert *alert = [[NSAlert alloc] init];
    NSString *discardTitle = @"Discard and Reload";
    alert.messageText = @"Reload Cartquilt?";
    if (quitting) {
        alert.messageText = @"Quit Cartquilt?";
        discardTitle = @"Discard and Quit";
    } else if (restarting) {
        alert.messageText = @"Restart Cartquilt to apply the update?";
        discardTitle = @"Discard and Restart";
    }
    alert.informativeText = @"Unsaved changes or pending saves may be lost.";
    NSButton *keep = [alert addButtonWithTitle:@"Keep Editing"];
    [alert addButtonWithTitle:discardTitle];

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
