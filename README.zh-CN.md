<p align="center">
  <a href="./README.md">English</a> · <strong>简体中文</strong>
</p>

<p align="center">
  <a href="https://measure.sh">
      <img width="1400" height="460" alt="Measure 标志" src="./frontend/dashboard/public/images/measure_logo.svg" />
  </a>
</p>
<p align="center">
  <a href="https://makeapullrequest.com"><img alt="欢迎提交 Pull Request" src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=shields"/></a>
  <a href="https://github.com/measure-sh/measure/commits"><img alt="GitHub 提交活跃度" src="https://img.shields.io/github/commit-activity/m/measure-sh/measure"/></a>
  <a href="https://github.com/measure-sh/measure/issues?q=is%3Aclosed"><img alt="GitHub 已关闭的 Issue 数量" src="https://img.shields.io/github/issues-closed/measure-sh/measure"/></a>
  <a href="https://swiftpackageindex.com/measure-sh/measure"><img alt="兼容的 Swift 版本" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fswiftpackageindex.com%2Fapi%2Fpackages%2Fmeasure-sh%2Fmeasure%2Fbadge%3Ftype%3Dswift-versions"/></a>
  <a href="https://swiftpackageindex.com/measure-sh/measure"><img alt="支持的系统平台" src="https://img.shields.io/endpoint?url=https%3A%2F%2Fswiftpackageindex.com%2Fapi%2Fpackages%2Fmeasure-sh%2Fmeasure%2Fbadge%3Ftype%3Dplatforms"/></a>
  <a href="https://central.sonatype.com/artifact/sh.measure/measure-android"><img alt="Maven Central 上的 Measure Android 版本" src="https://img.shields.io/maven-metadata/v.svg?metadataUrl=https%3A%2F%2Frepo1.maven.org%2Fmaven2%2Fsh%2Fmeasure%2Fmeasure-android%2Fmaven-metadata.xml&label=maven"/></a>
  <a href="https://pub.dev/packages/measure_flutter"><img alt="pub.dev 上的 Measure Flutter 版本" src="https://img.shields.io/pub/v/measure_flutter"/></a>
  <a href="https://www.npmjs.com/package/@measuresh/react-native"><img alt="npm 上的 Measure React Native 版本" src="https://img.shields.io/npm/v/@measuresh/react-native"/></a>
</p>

## 更快定位移动应用的线上问题

Measure 是 Firebase Crashlytics 的开源替代方案，帮助移动开发团队监控和排查应用崩溃、应用无响应（ANR）、功能缺陷和性能问题。

## 快速开始

1. 注册 [Measure Cloud](https://measure.sh)，或按[中文自部署指南](./frontend/dashboard/content/docs-zh/hosting/index.mdx)在自己的服务器上部署 Measure。
2. 登录控制台，选择应用对应的 [SDK 接入指南](./frontend/dashboard/content/docs-zh/index.mdx)，开始采集数据。

## 主要功能

### 会话回放 🎥

Measure 会自动记录点击、页面跳转和 HTTP 请求等事件。通过[会话回放](https://measure.sh/product/session-replays)，你可以按时间顺序查看问题发生前用户做了什么、应用如何响应。

<img alt="会话回放与事件时间线" src="./frontend/dashboard/public/images/product_screenshots/session_replays.webp" />

### 应用健康状况 📈

在[应用健康状况](https://measure.sh/product/app-health)页面查看关键指标及其变化幅度，判断最近的改动是否改善了用户体验。

<img alt="应用健康状况与关键指标变化" src="./frontend/dashboard/public/images/product_screenshots/app_health.webp" />

### 崩溃 💥 和应用无响应（ANR）⏳

自动采集[崩溃和 ANR](https://measure.sh/product/crashes-and-anrs)。用筛选条件缩小排查范围，再结合现场截图和详细的堆栈跟踪定位问题。

<img alt="崩溃和 ANR 详情" src="./frontend/dashboard/public/images/product_screenshots/crashes_and_anrs.webp" />

### 性能追踪 ⚡️

通过 Trace 和 Span [分析应用性能](https://measure.sh/product/performance-traces)。把一次复杂操作拆成多个步骤，比较每一步的耗时，找出性能瓶颈。

<img alt="性能追踪与各个 Span 的耗时" src="./frontend/dashboard/public/images/product_screenshots/performance_traces.webp" />

### 问题报告 🐞

用户可以摇动设备提交[问题报告](https://measure.sh/product/bug-reports)，你也可以通过 SDK 在应用内触发上报。报告会保留问题发生前的操作记录，帮助开发者复现问题。

<img alt="问题报告与用户操作记录" src="./frontend/dashboard/public/images/product_screenshots/bug_reports.webp" />

### 用户旅程 👣

通过[用户旅程](https://measure.sh/product/user-journeys)查看用户如何在应用的各个页面之间跳转，找出受问题影响最大的页面。

<img alt="用户在应用内的页面跳转路径" src="./frontend/dashboard/public/images/product_screenshots/user_journeys.webp" />

### 漏斗 🎯

跟踪关键流程中每一步的转化率及其变化趋势，找出用户在哪一步流失，排查阻碍他们完成操作的问题。

<img alt="漏斗各步骤的转化率与流失情况" src="./frontend/dashboard/public/images/product_screenshots/funnels.webp" />

### 网络性能 📡

监控整个应用的[网络性能](https://measure.sh/product/network-performance)，找出响应最慢或出错最频繁的接口，优先优化这些请求。

<img alt="网络请求耗时与错误情况" src="./frontend/dashboard/public/images/product_screenshots/network_performance.webp" />

### 自适应采集 💰

无需发布新版应用，即可[动态调整数据采集参数](https://measure.sh/product/adaptive-capture)。新版本上线时可以提高采样率，运行稳定后再调低，减少存储用量和费用。

<img alt="自适应采集设置" src="./frontend/dashboard/public/images/product_screenshots/adaptive_capture.webp" />

### Measure Agent 🧠

在 Slack 中直接提问，或通过 MCP 接入你的编程助手。Measure Agent 会结合崩溃、错误、会话和性能追踪数据，帮你[用自然语言排查问题](https://measure.sh/product/agent)。

<img alt="使用 Measure Agent 排查应用问题" src="./frontend/dashboard/public/images/product_screenshots/measure_agent.webp" />

## 项目目标

写出性能出色的移动应用并不容易。应用上线后，开发者往往还得在多个工具之间来回切换，拼凑出问题发生时的完整经过。

Measure 希望把移动应用的线上监控数据集中到一处，让开发者和 AI 助手能够基于同一份数据分析缺陷、定位根因并改善性能。

我们尽可能公开开发过程，根据社区和一线开发者的反馈决定下一步做什么。欢迎提交 Issue、发起 Pull Request、为项目点亮 ⭐，或把 Measure 推荐给其他开发者。

## 常用文档

1. [**快速入门**](./frontend/dashboard/content/docs-zh/index.mdx) · 选择 SDK，开始监控你的应用。
2. [**功能指南**](./frontend/dashboard/content/docs-zh/session-replay/index.mdx) · 从会话回放开始，了解如何排查线上问题。
3. [**贡献指南**](./CONTRIBUTING.zh-CN.md) · 搭建开发环境并参与项目开发。

## 支持平台

Measure 支持 [Android](./frontend/dashboard/content/docs-zh/getting-started/android.mdx)、[iOS](./frontend/dashboard/content/docs-zh/getting-started/ios.mdx)、[Flutter](./frontend/dashboard/content/docs-zh/getting-started/flutter.mdx) 和 [React Native](./frontend/dashboard/content/docs-zh/getting-started/react-native.mdx)。如果你的 Android 和 iOS 应用共享 Kotlin 代码，也可以参考 [Kotlin Multiplatform 接入指南](./frontend/dashboard/content/docs-zh/getting-started/kotlin-multiplatform.mdx)。

## 开发路线图

在 [GitHub Issues](https://github.com/measure-sh/measure/issues) 中查看正在开发和计划中的功能。

## 开源许可

Measure 完全开源，采用 [Apache 2.0 许可证](./LICENSE)。

## 维护者

- [@anupcowkur](https://github.com/anupcowkur)
- [@detj](https://github.com/detj)
- [@abhaysood](https://github.com/abhaysood)
- [@adwinross](https://github.com/adwinross)
- [@gandharva](https://github.com/gandharva)

## 贡献者

感谢每一位为 Measure 做出贡献的开发者！❤️ [查看完整贡献者名单](./README.md#contributors)

## Discord

欢迎加入 [Discord 社区](https://discord.gg/f6zGkBCt42)，和我们打个招呼！
