# 川崎ECCトレーニングサイト BLS計測器

BLS のトレーニングで、次の 3 つを計測する Web アプリです。

- 脈拍・呼吸の確認が、5 秒以上 10 秒以内か
- 胸骨圧迫を、1 分間に何回したか
- AED の到着から 45 秒以内に、除細動ができているか

あわせて、除細動から胸骨圧迫を再開するまでの秒数も計ります。30:2 のときは、換気による中断の長さと、30 回ごとの回数とテンポも計ります。

スマートフォンのブラウザだけで動き、インストールは要りません。

- BLS計測器（ver1.0）：<https://keiimai.github.io/kwskBLS/>
  - 英語版：<https://keiimai.github.io/kwskBLS/?lang=en>

> 教育・訓練用のツールです。
>
> 実際の患者の診療や臨床判断には使わないでください。
>
> 計測結果の正確さは保証しません。

## 使い方

1. 見出しの **30:2** か **連続** で、胸骨圧迫のやり方（30:2・連続胸骨圧迫）を選びます。
   - 初めは連続胸骨圧迫です。
   - 圧迫を数え始めると、リセットするまで変えられません。
   - 選んだやり方は、その端末に残ります。
2. 脈拍・呼吸の確認が始まったら **脈拍・呼吸確認開始** ボタンを、脈拍と呼吸がないと判断したら **脈拍なし・呼吸なし** ボタンを押します。
   - 画面が胸骨圧迫に変わります。
3. 胸骨圧迫 1 回ごとに、**圧迫** ボタンを押します。
   - 1 回目を押すと 1 分が始まり、1 分たつと自動で終わります。
   - 30:2 では、換気を始めたら **換気開始** ボタンを押します。大きなボタンが **胸骨圧迫再開** に変わるので、圧迫を再開したときに押します。この 1 回も圧迫として数えます。
4. AED が到着したら **AED到着** ボタンを、除細動したら **除細動実行** ボタンを押します。
   - 胸骨圧迫を数えている間も押せます。**AED到着** を押すと、胸骨圧迫はそこで終わり、画面が AED に変わります。
   - 胸骨圧迫の画面には戻りません。回数は、AED が到着するまでの数になります。
   - 除細動すると、画面が圧迫再開に変わります。圧迫を再開したら **胸骨圧迫再開** ボタンを押します。
5. **胸骨圧迫再開** を押すと、結果が出ます。
   - **詳しい結果** で、サイクルや中断の記録まで載った結果ページが開きます。
   - **結果を渡す** で出る図を iPad などのカメラで読み取ると、大きな画面で結果が開きます。
6. **次の人へ** で、すべて消去します。
7. 間違えたときは、見出しの **リセット** で、すべて消去して最初からやり直します。
   - 項目ごとに途中からやり直すことはできません。
8. 見出しの **共有** ボタンを押すと、この計測器を開く QR コードが画面いっぱいに出ます。
   - **共有** と **リセット** は、詳しい結果のページの右上にもあります。結果ページの **リセット** は、計測を消して計測画面を最初から開きます（結果の一覧は消しません）。
   - どこかを押すと閉じます。

項目は、脈拍・呼吸 → 胸骨圧迫 → AED → 圧迫再開 の順に進むだけで、前の項目には戻りません。上の枠を押すと、先の胸骨圧迫や AED にとべます（脈拍・呼吸の確認や胸骨圧迫をとばして計るとき）。計測している間と、もう始まった項目の枠は押せません。

### 振動とクリック音

- 圧迫を 1 回押すごとに、振動（iPhone では軽い触感）かクリック音が返ります。
- 見出しの **圧迫音 あり**・**圧迫音 なし** で、圧迫のクリック音を切り替えます。
- iPhone の触感は、iOS のバージョンや設定によっては出ないことがあります。

### 電波のない所で使うとき

- 一度、電波のある所でこのページを開いておきます。
- そのあとは、電波がなくても開けます。
- ホーム画面に追加すると、アプリのようにアイコンから開けます。

### 画面の見方

画面には、上から次の順に表示されます。

- 見出し（胸骨圧迫のやり方の切り替え・音・共有・リセット）
- 4 つの項目の結果
- 今の項目の時間または回数と、判定
- 操作するボタン

胸骨圧迫は、回数をそのまま示し、良し悪しはテンポ（毎分 100〜120）で判定します。

- 数えている間は、直近 5 回のテンポの移動平均を出します。今の値と、5 回前・10 回前の値を並べて推移を示します（例：「テンポ 110 → 110 → 123/分（速い）」）。
  - 5 回目から出ます。色は今の値で決まります（良好は緑、遅い・速いは赤）。
- 30:2 では、換気の間は「換気中 ◯秒」を出します。7 秒までは緑、7 秒から黄、10 秒に届くと赤になります。
- 30:2 で、換気開始を押さずに圧迫が止まったときも「中断 ◯秒」を出し、同じように色が変わります。
- 連続胸骨圧迫では、圧迫が止まると「中断 ◯秒」を出します。こちらは判定しません。
- AED は、到着から 35 秒までは緑、35 秒から黄、45 秒を超えると赤になります。
- 除細動のあとは、圧迫再開の画面で再開までの秒数を出します。7 秒までは緑、7 秒から黄、10 秒に届くと赤になります。

色は、どの項目でも同じ意味です。緑は良好、黄は悪い時間が近い、赤は良好でない、灰はまだ判定できないことを表します。画面の下のボタンには、判定の色を使いません（始める・次へ進むボタンは紺、記録するボタンは青）。

結果ページの「テンポの推移（直近5回の移動平均）」では、テンポの移動平均を、1 分の時間の流れに沿って線で示します。100〜120 の帯から外れた所は赤い線になります。図の上で指を動かすと、その時刻の値が出ます。

計り方と判定の詳細は [docs/spec.md](docs/spec.md) にあります。

計測した内容はサーバーに送りません。タブを閉じると消えます。結果ページの一覧は、結果を開いた端末の中にだけ残ります。

QRコードは株式会社デンソーウェーブの登録商標です。

## 関連するもの

- CCF計測器：<https://github.com/keiimai/kwskCCF>

## 制作に使ったもの

- 開発には Claude Opus 5.5（Anthropic）を使いました。

---

# Kawasaki ECC Training Site BLS Timer

A web app that measures three things during BLS training.

- Whether the pulse and breathing check takes at least 5 seconds and no more than 10 seconds
- How many chest compressions are given in 1 minute
- Whether a shock is delivered within 45 seconds of AED arrival

It also measures the time from the shock to resuming compressions. In 30:2 mode, it also measures the pauses for breaths and the count and rate of each cycle of 30.

It runs in a smartphone browser. No installation is needed.

- BLS Timer (ver1.0): <https://keiimai.github.io/kwskBLS/?lang=en>
  - Japanese version: <https://keiimai.github.io/kwskBLS/>

> This is a tool for education and training.
>
> Do not use it for actual patient care or clinical decisions.
>
> The accuracy of the measurements is not guaranteed.

## How to use

1. In the header, choose **30:2** or **Cont.** (continuous compressions).
   - Once you start counting compressions, you cannot change it until you reset.
   - Continuous is selected at first.
   - The choice is kept on the device.
2. Press **Start pulse check** when the pulse and breathing check begins, and **No pulse, no breathing** when you decide there is no pulse and no breathing.
   - The screen changes to chest compressions.
3. Press **Compression** once for each chest compression.
   - The first press starts the minute. It ends automatically after 1 minute.
   - In 30:2 mode, press **Start breaths** when the breaths begin. The large button changes to **Resume compressions**. Press it when compressions resume. This press also counts as a compression.
4. Press **AED arrived** when the AED arrives, and **Deliver shock** when the shock is delivered.
   - You can press **AED arrived** while counting compressions. It ends the compressions there and switches the screen to the AED.
   - The screen does not go back to compressions. The count is the number of compressions until the AED arrived.
   - After the shock, the screen changes to Resume. Press **Resume compressions** when compressions resume.
5. Pressing **Resume compressions** shows the results.
   - **Details** opens the results page, which also shows each cycle and pause.
   - Scan the code shown by **Hand off results** with an iPad or another camera to open the results on a large screen.
6. **Next person** clears everything.
7. If you make a mistake, **Reset** in the header clears everything so you can start from the beginning.
   - You cannot redo a single item partway through.
8. Press the **Share** button in the header to show a full-screen QR code that opens this app.
   - **Share** and **Reset** are also at the top right of the results page. **Reset** there clears the measurement and opens the timer from the beginning (the list of results is kept).
   - Tap anywhere to close it.

The items only move forward: Pulse check → Compressions → AED → Resume. They never go back to an earlier item. Tap a box at the top to skip ahead to Compressions or AED (when you skip the pulse check or the compressions). The boxes cannot be tapped while an item is running, or for an item that has already started.

### Vibration and click sound

- Each compression press gives a vibration (a light haptic tick on iPhone) or a click sound.
- **Click on** / **Click off** in the header switches the click sound for compressions.
- The haptic tick on iPhone may not work, depending on the iOS version and settings.

### Using it without a connection

- Open this page once where you have a connection.
- After that, it opens even without a connection.
- Add it to your home screen to open it from an icon, like an app.

### Reading the screen

The screen shows the following, from top to bottom:

- Header (compression mode, sound, share, reset)
- Results of the four items
- Time or count of the current item, and its rating
- Buttons

For chest compressions, the count is shown as it is, and the rating is based on the compression rate (100–120/min).

- While counting, the screen shows the moving average of the rate over the last 5 compressions, with the values 5 and 10 compressions earlier to show the trend (for example, "Rate 110 → 110 → 123/min (Too fast)").
  - It starts at the 5th compression. The color follows the current value (green when good, red when too slow or too fast).
- In 30:2 mode, the screen shows the length of the breaths: green up to 7 seconds, yellow from 7 seconds, and red at 10 seconds.
- In 30:2 mode, when compressions stop without **Start breaths**, the screen also shows the length of the pause, with the same colors.
- In Continuous mode, the screen shows the length of a pause but does not rate it.
- The AED screen is green up to 35 seconds after arrival, yellow from 35 seconds, and red after 45 seconds.
- After the shock, the Resume screen shows the time until compressions resume: green up to 7 seconds, yellow from 7 seconds, and red at 10 seconds.

The colors mean the same thing for every item: green is good, yellow means the limit is near, red is not good, and gray means not rated yet. The buttons at the bottom never use these colors (dark navy to start or move on, blue to record).

On the results page, "Rate trend (moving average of 5)" draws the moving average over the minute. The line is red where it leaves the 100–120 band. Move a finger over the chart to see the value at that time.

The measurements and ratings are described in detail in [docs/spec.md](docs/spec.md) (in Japanese).

The measurements are not sent to any server. They are cleared when you close the tab. The list on the results page is kept only on the device that opened the results.

QR Code is a registered trademark of DENSO WAVE INCORPORATED.

## Related

- CCF Calculator: <https://github.com/keiimai/kwskCCF>

## Tools used

- Developed with Claude Opus 5.5 (Anthropic).
