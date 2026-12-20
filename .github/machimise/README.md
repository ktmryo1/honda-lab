# まちみせ 4県の話題ランキング

長崎・福岡・佐賀・熊本の総合と県別で同じ候補を使う。毎朝 06:23 日本時間に GitHub Actions が集計を開始する。実際の開始は GitHub の混雑で遅れる場合がある。PC の起動、ログイン、API キーは不要。

- [実行履歴・手動更新](https://github.com/ktmryo1/honda-lab/actions/workflows/machimise-ranking.yml) で main の Run workflow を実行できる。コード・依存定義の変更時にも更新する。
- [公開データ](https://raw.githubusercontent.com/ktmryo1/honda-lab/machimise-data/ranking.json) は画面用。machimise-data ブランチの sources.json は抽出済みの店舗情報、参照先、確認済み URL と閉店判定用の差分。見出しや記事本文は保存しない。2ファイルを同時にコミットし、Pages や他の自動更新とは分けている。
- sources.mjs で配信元、許可 URL、取得上限を管理。各地域の経済新聞のアクセス順位と RSS、号外NET、ながさきさんぽ、くまもとオンライン、開店閉店.com の各地域フィードを使用。提供元追加時は店舗情報を特定できるものだけを stores.mjs に追加し、画面側の許可ドメインも確認する。
- rank.mjs は直近180日間の掲載を集計し、掲載日、掲載元数、記事のアクセス順位で採点する。地元紙の最高順位が1位で54点、以降3点ずつ減点。当日掲載で30点、1日ごとに1/6点減点。異なる媒体2つ以上で16点。小数第1位で丸め、同点は最新掲載日が新しい順、続いて記事URL順。口コミ数や来店数を表す指標ではない。
- 各県で経済新聞の情報を取得できない、候補の急減、最近の記事や順位の欠落などは更新を失敗させ前回版を維持する。部分障害時は媒体別の取得日時を保持し、3日以上前のアクセス順位は加点しない。失敗時は実行ログにある配信元、HTTP応答とHTML構造を確認し、修正後に再実行する。長期間リポジトリに更新がない場合は Actions のスケジュール有効状態も確認する。

## 保守

Node 24 で npm ci --ignore-scripts、npm test を実行。実データの更新テストは machimise-data の2ファイルを別ディレクトリにコピーし、環境変数 RANKING_DIR にそのパスを指定し npm run update。初期取り込みは空の作業場所で node prime.mjs、node update.mjs --initial の順に1回のみ実行。.cache は公開禁止。通常更新では不要。
