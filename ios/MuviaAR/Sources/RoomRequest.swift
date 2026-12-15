import Foundation

struct RemoteFurnitureItem: Equatable, Identifiable {
    let id: String
    let title: String
    let modelURL: URL
}

struct RoomRequest: Equatable {
    let items: [RemoteFurnitureItem]
    let demoCount: Int
    let returnURL: URL?

    static let defaultDemo = RoomRequest(items: [], demoCount: 3, returnURL: nil)

    private static func webURL(_ value: String?) -> URL? {
        guard let value,
              let url = URL(string: value),
              let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            return nil
        }
        return url
    }

    static func parse(from url: URL) -> RoomRequest {
        guard var components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return .defaultDemo
        }
        // URLSearchParams encodes spaces as "+" and literal plus signs as "%2B".
        let query = components.percentEncodedQuery
        components.percentEncodedQuery = query?.replacingOccurrences(of: "+", with: "%20")
        let queryItems = components.queryItems ?? []
        let urls = queryItems.filter { $0.name == "u" }.compactMap { $0.value }
        let titles = queryItems.filter { $0.name == "t" }.compactMap { $0.value }

        var parsedItems: [RemoteFurnitureItem] = []
        for (index, rawURL) in urls.prefix(8).enumerated() {
            guard let modelURL = webURL(rawURL) else { continue }
            let title = index < titles.count && !titles[index].isEmpty
                ? titles[index]
                : "Piece \(index + 1)"
            parsedItems.append(
                RemoteFurnitureItem(id: "\(index)-\(rawURL)", title: title, modelURL: modelURL)
            )
        }

        let returnURL = webURL(queryItems.first(where: { $0.name == "returnUrl" })?.value)

        if parsedItems.count >= 2 {
            return RoomRequest(items: parsedItems, demoCount: 0, returnURL: returnURL)
        }

        let demo = queryItems.first(where: { $0.name == "demo" })?.value
        let requestedDemo = demo.flatMap { Int($0) } ?? defaultDemo.demoCount
        let clampedDemo = min(max(requestedDemo, 2), 6)
        return RoomRequest(items: [], demoCount: clampedDemo, returnURL: returnURL)
    }
}
