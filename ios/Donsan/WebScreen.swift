import SwiftUI
import WebKit
import SafariServices

/// donsan.kr 화면. 돈산 주소는 앱 안에서, 다른 주소(기사·텔레그램 등)는 사파리 창·해당 앱으로 연다.
struct WebScreen: UIViewControllerRepresentable {
    @Binding var showSettings: Bool
    func makeUIViewController(context: Context) -> WebViewController {
        let vc = WebViewController()
        vc.onSettings = { showSettings = true }
        return vc
    }
    func updateUIViewController(_ vc: WebViewController, context: Context) {}
}

/// 웹 → 앱 메시지를 약하게 잡아 순환 참조를 막는 중간 다리
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ t: WKScriptMessageHandler) { target = t }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        target?.userContentController(c, didReceive: m)
    }
}

final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    var onSettings: (() -> Void)?
    private var web: WKWebView!
    private let offline = OfflineView()
    private var loadedOnce = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.03, green: 0.04, blue: 0.04, alpha: 1) : UIColor(red: 0.953, green: 0.957, blue: 0.945, alpha: 1) }

        let ucc = WKUserContentController()
        // 사이트가 '앱 안'인지 알 수 있게(앱 설치 버튼 → 알림 설정 버튼으로 바뀜)
        let js = "window.DS_NATIVE={platform:'ios',version:'\(AppInfo.version)',settings:function(){window.webkit.messageHandlers.donsan.postMessage({action:'settings'})}};"
        ucc.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        ucc.add(WeakHandler(self), name: "donsan")

        let cfg = WKWebViewConfiguration()
        cfg.userContentController = ucc
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.applicationNameForUserAgent = "DonsanApp/iOS"
        cfg.websiteDataStore = .default()

        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never // 사이트가 safe-area 를 직접 처리함
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)

        let rc = UIRefreshControl()
        rc.addTarget(self, action: #selector(pullRefresh(_:)), for: .valueChanged)
        web.scrollView.refreshControl = rc

        offline.isHidden = true
        offline.onRetry = { [weak self] in self?.retry() }
        offline.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(offline)

        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            offline.topAnchor.constraint(equalTo: view.topAnchor),
            offline.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            offline.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            offline.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])

        NotificationCenter.default.addObserver(self, selector: #selector(openFromPush(_:)), name: .donsanOpenURL, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(becameActive), name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(wentBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)

        // 시작 주소: 알림을 눌러 켰으면 그 주소, 시험용 실행 인자(-startURL, 스크린샷 작업)가 있으면 그 주소(돈산만)
        if let u = Push.pendingURL { Push.pendingURL = nil; load(u) }
        else if let s = UserDefaults.standard.string(forKey: "startURL"), let u = URL(string: s), AppInfo.hosts.contains(u.host ?? "") { load(u) }
        else { load(AppInfo.site) }
    }

    private func load(_ url: URL) {
        web.load(URLRequest(url: url))
    }

    @objc private func pullRefresh(_ rc: UIRefreshControl) {
        if web.url == nil { load(AppInfo.site) } else { web.reload() }
    }

    private func retry() {
        offline.isHidden = true
        if let u = web.url, AppInfo.hosts.contains(u.host ?? "") { web.reload() } else { load(AppInfo.site) }
    }

    @objc private func openFromPush(_ n: Notification) {
        guard let url = n.object as? URL else { return }
        Push.pendingURL = nil
        if AppInfo.hosts.contains(url.host ?? "") { load(url) } else { openOutside(url) }
    }

    // 오래 백그라운드에 있다 돌아오면(30분+) 새로 불러 최신 화면으로
    private var hiddenAt: Date?
    @objc private func becameActive() {
        if let t = hiddenAt, Date().timeIntervalSince(t) > 1800, offline.isHidden { web.reload() }
        hiddenAt = nil
    }
    @objc private func wentBackground() { hiddenAt = Date() }

    // MARK: 웹 → 앱
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let body = m.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "settings":
            onSettings?()
        case "share":
            var items: [Any] = []
            if let t = body["text"] as? String { items.append(t) }
            if let s = body["url"] as? String, let u = URL(string: s) { items.append(u) }
            guard !items.isEmpty else { return }
            let av = UIActivityViewController(activityItems: items, applicationActivities: nil)
            av.popoverPresentationController?.sourceView = view
            present(av, animated: true)
        case "haptic":
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        default:
            break
        }
    }

    // MARK: 주소 이동
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url else { return decisionHandler(.cancel) }
        let scheme = url.scheme?.lowercased() ?? ""
        if scheme == "about" || scheme == "blob" || scheme == "data" { return decisionHandler(.allow) }
        if (scheme == "https" || scheme == "http") && AppInfo.hosts.contains(url.host ?? "") {
            return decisionHandler(.allow)
        }
        // 광고·통계 같은 하위 프레임은 그대로 두고, 사람이 누른 바깥 주소만 밖에서 연다
        if action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
        openOutside(url)
        decisionHandler(.cancel)
    }

    // target=_blank · window.open
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if AppInfo.hosts.contains(url.host ?? "") { webView.load(action.request) } else { openOutside(url) }
        }
        return nil
    }

    private func openOutside(_ url: URL) {
        let scheme = url.scheme?.lowercased() ?? ""
        if (scheme == "https" || scheme == "http") && url.host != "t.me" {
            let sf = SFSafariViewController(url: url)
            sf.preferredControlTintColor = UIColor(named: "AccentColor")
            present(sf, animated: true)
        } else {
            UIApplication.shared.open(url)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loadedOnce = true
        offline.isHidden = true
        web.scrollView.refreshControl?.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    private func failed(_ error: Error) {
        web.scrollView.refreshControl?.endRefreshing()
        let code = (error as NSError).code
        if code == NSURLErrorCancelled { return }
        offline.isHidden = false
    }

    // 웹 화면 프로세스가 메모리 때문에 꺼지면 다시 불러옴(흰 화면 방지)
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }
}

/// 인터넷이 끊겼을 때 보이는 화면
final class OfflineView: UIView {
    var onRetry: (() -> Void)?
    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .systemBackground
        let icon = UIImageView(image: UIImage(systemName: "wifi.slash"))
        icon.tintColor = .secondaryLabel
        icon.preferredSymbolConfiguration = .init(pointSize: 40, weight: .regular)
        let title = UILabel()
        title.text = "인터넷 연결을 확인해 주세요"
        title.font = .preferredFont(forTextStyle: .headline)
        let sub = UILabel()
        sub.text = "연결되면 다시 시도를 눌러 주세요"
        sub.font = .preferredFont(forTextStyle: .subheadline)
        sub.textColor = .secondaryLabel
        var cfg = UIButton.Configuration.filled()
        cfg.title = "다시 시도"
        cfg.baseBackgroundColor = UIColor(named: "AccentColor")
        cfg.contentInsets = .init(top: 10, leading: 22, bottom: 10, trailing: 22)
        let btn = UIButton(configuration: cfg, primaryAction: UIAction { [weak self] _ in self?.onRetry?() })
        let stack = UIStackView(arrangedSubviews: [icon, title, sub, btn])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 12
        stack.setCustomSpacing(24, after: sub)
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerXAnchor.constraint(equalTo: centerXAnchor),
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
    }
    required init?(coder: NSCoder) { fatalError() }
}
