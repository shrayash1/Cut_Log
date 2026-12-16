import SwiftUI

@main
struct CutLogApp: App {
    @StateObject private var store = Store()
    @StateObject private var ai = AISettings()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .environmentObject(ai)
        }
    }
}

struct RootView: View {
    @EnvironmentObject var store: Store

    var body: some View {
        TabView(selection: $store.tab) {
            NavigationStack { TodayView() }
                .tabItem { Label("Today", systemImage: "fork.knife") }.tag(0)
            NavigationStack { CoachView() }
                .tabItem { Label("Coach", systemImage: "bubble.left.and.bubble.right") }.tag(1)
            NavigationStack { TrendsView() }
                .tabItem { Label("Progress", systemImage: "chart.line.uptrend.xyaxis") }.tag(2)
            NavigationStack { SettingsView() }
                .tabItem { Label("Settings", systemImage: "gearshape") }.tag(3)
        }
    }
}
