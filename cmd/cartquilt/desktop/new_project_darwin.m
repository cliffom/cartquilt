#import <Cocoa/Cocoa.h>
#import "_cgo_export.h"

// The selected URL is the parent. Keeping the new name in a separate field
// lets Go reserve the child directory without AppKit ever offering Replace.
@interface CartquiltProjectName : NSObject <NSOpenSavePanelDelegate>
@property(retain) NSTextField *field;
@end

@implementation CartquiltProjectName
- (void)focusNameOnPresentation:(NSNotification *)notification {
    NSOpenPanel *panel = notification.object;
    [NSNotificationCenter.defaultCenter removeObserver:self name:NSWindowDidBecomeKeyNotification object:panel];
    // AppKit assigns focus to the folder list as the sheet becomes key.
    // After that handoff, edit the name in the accessory's own window.
    dispatch_async(dispatch_get_main_queue(), ^{
        if (panel.delegate == self && [self.field.window makeFirstResponder:self.field]) {
            [self.field selectText:nil];
        }
    });
}

- (BOOL)panel:(id)sender validateURL:(NSURL *)url error:(NSError **)error {
    NSString *name = [self.field.stringValue stringByTrimmingCharactersInSet:
                      [NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (name.length && ![name isEqualToString:@"."] && ![name isEqualToString:@".."] &&
        ![name containsString:@"/"] && ![name containsString:@"\0"]) {
        return YES;
    }
    if (error) {
        *error = [NSError errorWithDomain:@"Cartquilt" code:1 userInfo:@{
            NSLocalizedDescriptionKey: @"Enter a project name that is a single folder name."
        }];
    }
    return NO;
}
- (void)dealloc {
    [_field release];
    [super dealloc];
}
@end

void showNewProjectPanel(void *window, const char *previousPath, const char *message, uintptr_t result) {
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.canChooseFiles = NO;
    panel.canChooseDirectories = YES;
    panel.allowsMultipleSelection = NO;
    panel.canCreateDirectories = YES;
    panel.prompt = @"Create";
    panel.message = [NSString stringWithUTF8String:message];

    NSString *previous = [NSString stringWithUTF8String:previousPath];
    if (previous.length) {
        panel.directoryURL = [NSURL fileURLWithPath:previous.stringByDeletingLastPathComponent isDirectory:YES];
    }
    CartquiltProjectName *entry = [[CartquiltProjectName alloc] init];
    entry.field = [NSTextField textFieldWithString:previous.length ? previous.lastPathComponent : @"Untitled Project"];
    entry.field.accessibilityLabel = @"Project name";
    [entry.field.widthAnchor constraintEqualToConstant:240].active = YES;
    NSTextField *label = [NSTextField labelWithString:@"Project name"];
    NSStackView *row = [NSStackView stackViewWithViews:@[label, entry.field]];
    row.edgeInsets = NSEdgeInsetsMake(6, 0, 6, 0);
    [row setFrameSize:row.fittingSize];
    panel.accessoryView = row;
    panel.accessoryViewDisclosed = YES;
    panel.delegate = entry;
    [NSNotificationCenter.defaultCenter addObserver:entry selector:@selector(focusNameOnPresentation:)
                                               name:NSWindowDidBecomeKeyNotification object:panel];
    [panel beginSheetModalForWindow:(NSWindow *)window completionHandler:^(NSModalResponse response) {
        NSURL *path = nil;
        if (response == NSModalResponseOK) {
            NSString *name = [entry.field.stringValue stringByTrimmingCharactersInSet:
                              [NSCharacterSet whitespaceAndNewlineCharacterSet]];
            path = [panel.URL URLByAppendingPathComponent:name isDirectory:YES];
        }
        [NSNotificationCenter.defaultCenter removeObserver:entry name:NSWindowDidBecomeKeyNotification object:panel];
        panel.delegate = nil;
        cartquiltNewProjectSelection(result, (char *)path.fileSystemRepresentation);
    }];
    [entry release];
}
