# iOSビルドの起動方法

- build-request.txt の1行目=アプリ、2行目=macos-26 を書き換えて main に push するとビルド開始
- macos-15 / macos-15-intel は Xcode 26.3 止まりで expo-modules-jsi がコンパイルできないため使わない
- macOS arm64 混雑時は約15分で取り消される（retry ジョブで自動再実行可。現在は上限1で停止中）
