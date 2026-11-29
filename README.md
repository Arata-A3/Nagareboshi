# 星屑の観測者

夜空を横切る流れ星を捕まえて星屑を集め、星座を復元していく放置系クリッカーゲーム。

遊ぶ: https://arata-a3.github.io/Nagareboshi/

## 遊び方

1. 夜空を流れる流れ星をクリック（タップ）して捕まえ、星屑を集めます。レアな流れ星ほどたくさんもらえ、エピック・レジェンダリーは「流星の破片」も落とします。
2. 「技術強化」で捕まえやすくし、「観測設備」で星屑を自動で集めます。
3. 「星座復元」で星座を夜空によみがえらせると、ずっと続くボーナスが付きます。黄道十二星座をそろえると、隠された星座が現れます。
4. 今回の累計星屑が 1M を超えたら「宇宙の神秘」で超新星爆発。破片を手に入れて最初からやり直し、より速く進めるようになります。
5. 破片は「破片の工房」で、超新星爆発のあとも残る強化に使えます。
6. ときどき流星群がやってきます（30 秒ほど、流れ星が降りそそぎます）。
7. 「観測記録」で統計と実績を見られます。実績を 1 つ達成するごとに生産が +2% になります。

画面の左下の版（v1.10 など）を押すと、変更の記録が見られます。

## 作り

- `index.html`・`style.css`・`app.js` だけで動きます（外部のライブラリは使っていません）。
- セーブはブラウザの localStorage（キー `nagareboshi_idle_save`）に、10 秒ごとと画面を閉じるときに保存します。
- 版と変更の記録は `version.json` にまとめています。版を上げるときは `app.js` の `APP_VERSION` と、`index.html` の `?v=` もそろえます。
- ホーム画面に追加して使えます（`manifest.webmanifest`・`sw.js`）。
- 日本語フォントは、ゲームで使う文字だけを入れています。画面の文字を変えたら `python tools/subset_font.py` で作り直します（要 `pip install fonttools brotli`）。足りない文字があるとテストが知らせます。

## テスト

```
node tests/run.mjs
```

小さな HTTP サーバーとヘッドレス Chrome で、セーブ・入力・スマホの配置・破片の工房・実績などを確かめます。Chrome の場所が違うときは環境変数 `CHROME_PATH` で指定します。

## ライセンス

- フォント Outfit（`fonts/Outfit-latin.woff2`）: SIL Open Font License 1.1（`fonts/OFL-Outfit.txt`）
- フォント Noto Sans JP（`fonts/NotoSansJP-subset.woff2`、ゲームで使う文字だけを抜き出したもの）: SIL Open Font License 1.1（`fonts/OFL-NotoSansJP.txt`）
