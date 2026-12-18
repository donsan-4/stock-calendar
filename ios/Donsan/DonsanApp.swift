// 돈산 아이폰 앱: donsan.kr 을 보여 주는 화면 + 앱에서만 되는 것(푸시 알림·알림 설정·투자 고지·당겨서 새로고침·오프라인 화면)
import SwiftUI
import UserNotifications

@main
struct DonsanApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    var body: some Scene {
        WindowGroup { RootView() }
    }
}

enum AppInfo {
    static let site = URL(string: "https://donsan.kr/?ref=ios")!
    static let hosts: Set<String> = ["donsan.kr", "www.donsan.kr"]
    static var version: String {
        let v = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
        let b = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "1"
        return "\(v) (\(b))"
    }
    static let disclaimer = "돈산은 시장 흐름을 정리해 보여 주는 투자 참고용 정보 서비스입니다. 특정 종목의 매수·매도를 권유하지 않으며, 투자 판단과 그 결과의 책임은 투자자 본인에게 있습니다. 시세·뉴스·통계는 지연되거나 틀릴 수 있습니다."
}

extension Notification.Name {
    static let donsanOpenURL = Notification.Name("donsanOpenURL")
}

struct RootView: View {
    @AppStorage("disclaimerOK") private var disclaimerOK = false
    @State private var showSettings = false

    var body: some View {
        WebScreen(showSettings: $showSettings)
            .ignoresSafeArea()
            .sheet(isPresented: $showSettings) { SettingsView() }
            .fullScreenCover(isPresented: Binding(get: { !disclaimerOK }, set: { disclaimerOK = !$0 })) {
                WelcomeView {
                    disclaimerOK = true
                    Push.askPermission()
                }
            }
    }
}

/// 처음 한 번: 투자 참고 정보 고지 → 확인하면 알림 허용을 물음
struct WelcomeView: View {
    let onDone: () -> Void
    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            Spacer()
            Text("돈산").font(.system(size: 34, weight: .heavy))
            Text("돈의 흐름을 쫓습니다").font(.title3.weight(.semibold)).foregroundStyle(.secondary)
            VStack(alignment: .leading, spacing: 10) {
                Label("오늘 돈이 몰린 주도테마·주도주", systemImage: "chart.bar.fill")
                Label("장전 당일뉴스와 1분시황", systemImage: "newspaper.fill")
                Label("시장 알림·1분시황 푸시", systemImage: "bell.badge.fill")
            }
            .font(.body.weight(.medium))
            .padding(.top, 8)
            Spacer()
            Text(AppInfo.disclaimer)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Button(action: onDone) {
                Text("확인하고 시작하기")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
            }
            .buttonStyle(.borderedProminent)
        }
        .padding(24)
        .interactiveDismissDisabled()
    }
}
