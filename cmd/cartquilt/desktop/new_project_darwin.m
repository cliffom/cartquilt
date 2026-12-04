#import <Cocoa/Cocoa.h>
#import "_cgo_export.h"

@interface CartquiltCreationPanel : NSObject <NSOpenSavePanelDelegate>
@property(copy) NSString *retryMessage;
@end

@implementation CartquiltCreationPanel
- (NSString *)panel:(NSSavePanel *)panel userEnteredFilename:(NSString *)filename confirmed:(BOOL)confirmed {
    if (!confirmed) return filename;
    NSString *name = [filename stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    if (!name.length || [name isEqualToString:@"."] || [name isEqualToString:@".."] ||
        [name containsString:@"/"] || [name containsString:@"\0"]) {
        self.retryMessage = @"Enter a project name that is a single folder name.";
    } else {
        NSURL *candidate = [panel.directoryURL URLByAppendingPathComponent:filename];
        if (!candidate || ![NSFileManager.defaultManager attributesOfItemAtPath:candidate.path error:NULL]) {
            return filename;
        }
        self.retryMessage = [NSString stringWithFormat:@"“%@” is already in use. Choose a different name or location.", name];
    }
    // Reject before AppKit offers Replace. Re-presenting the sheet restores the
    // editable name selection and exposes the reason in both panel sizes.
    dispatch_async(dispatch_get_main_queue(), ^{ [panel cancel:nil]; });
    return nil;
}

- (void)dealloc {
    [_retryMessage release];
    [super dealloc];
}
@end

static void presentCreationSheet(NSWindow *window, NSURL *directory, NSString *name,
                                 NSString *message, uintptr_t result) {
    NSSavePanel *panel = [NSSavePanel savePanel];
    panel.nameFieldLabel = @"Project name:";
    panel.nameFieldStringValue = name;
    panel.prompt = @"Create";
    panel.canCreateDirectories = YES;
    panel.showsTagField = NO;
    if (directory) panel.directoryURL = directory;
    if (message.length) panel.message = message;

    CartquiltCreationPanel *delegate = [[CartquiltCreationPanel alloc] init];
    panel.delegate = delegate;
    [panel beginSheetModalForWindow:window completionHandler:^(NSModalResponse response) {
        panel.delegate = nil;
        if (delegate.retryMessage) {
            presentCreationSheet(window, panel.directoryURL, panel.nameFieldStringValue, delegate.retryMessage, result);
        } else {
            NSURL *url = response == NSModalResponseOK ? panel.URL : nil;
            NSString *name = [url.lastPathComponent stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
            NSURL *folder = [url.URLByDeletingLastPathComponent URLByAppendingPathComponent:name isDirectory:YES];
            cartquiltNewProjectSelection(result, (char *)folder.fileSystemRepresentation);
        }
    }];
    [delegate release];
}

void showNewProjectPanel(void *window, const char *previousPath, const char *message, uintptr_t result) {
    NSString *previous = [NSString stringWithUTF8String:previousPath];
    NSURL *directory = previous.length ? [NSURL fileURLWithPath:previous.stringByDeletingLastPathComponent isDirectory:YES] : nil;
    presentCreationSheet((NSWindow *)window, directory, previous.length ? previous.lastPathComponent : @"Untitled Project",
                         [NSString stringWithUTF8String:message], result);
}
