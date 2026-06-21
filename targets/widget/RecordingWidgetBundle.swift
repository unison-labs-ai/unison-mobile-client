import SwiftUI
import WidgetKit

// The widget extension's entry point. Only the Live Activity is registered here; if
// the project ever adds Home/Lock-Screen widgets they'd join this bundle.
@main
struct UnisonRecordingWidgetBundle: WidgetBundle {
  var body: some Widget {
    if #available(iOS 16.2, *) {
      RecordingLiveActivity()
    }
  }
}
