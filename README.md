# Workout Log

筋トレ記録用の共有Webアプリです。

## 仕組み

- 画面は `index.html` / `styles.css` / `app.js`
- 共有データは Node サーバーの `/api/data` で読み書き
- 保存先は標準では `data/workout-log.json`
- `DATA_DIR` 環境変数を指定すると保存先ディレクトリを変更できます
- 誰かが保存すると、同じ公開URLを見る全員が同じデータを参照します
- 競合した場合は最後に保存した内容が最新になります

## ローカル起動

Node.js 18以上が必要です。

```bash
npm start
```

起動後に開くURL:

```text
http://localhost:4173
```

## 公開方法

静的ホスティングではなく、Node サーバーを起動できるサービスに公開してください。

おすすめ:

- Render
- Railway
- Fly.io

Renderの場合:

1. GitHubにこのフォルダをアップロード
2. Renderで「New Web Service」を作成
3. Build Command は空欄または `npm install`
4. Start Command は `npm start`
5. 公開URLにアクセス

データを確実に残したい場合は、永続ディスクを追加して `DATA_DIR` にそのマウント先を指定してください。
ディスクなしの無料環境では、サーバー再起動や再デプロイで記録が消える可能性があります。

## 注意

今の仕様は「魁人」アカウントの共有メモ帳に近い作りです。
URLを知っている人なら誰でも見れて、誰でも上書き保存できます。

本格的なログイン、ユーザー別データ、削除権限、バックアップが必要なら、Firebase / Supabase / PostgreSQL などに移行してください。
