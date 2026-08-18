<p align="center">
  <img src="assets/brand/markprobe-wordmark.svg" alt="MarkProbe" width="520">
</p>

<p align="center">
  <strong>开源 AI 水印与内容来源证据扫描器。</strong><br>
  是不是 AI？别猜，检查证据。
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="docs/architecture.md">系统架构</a> ·
  <a href="docs/evidence-model.md">证据模型</a> ·
  <a href="SECURITY.md">安全说明</a>
</p>

![MarkProbe 界面](assets/social/hero-dark.png)

MarkProbe 扫描文本、图片、音频、视频和 PDF 中的机器可验证来源信号。它会把密码学来源、密钥水印、可编辑元数据和统计启发式严格分开，而不是拼成一个误导性的“AI 百分比”。

> **解释边界：** `NO SUPPORTED SIGNAL FOUND` 不代表内容一定由人类创作。

## 仓库内已经包含

- 基于 Node.js 22、无需安装依赖即可运行的便携 Web 扫描器。
- 支持 JSON、Markdown、HTML、SARIF 的跨平台 CLI。
- 通过可选官方 Node SDK 接入 C2PA Content Credentials。
- SDK 缺失时只报告未验证的 C2PA/JUMBF 字节信号，绝不伪装成密码学验证。
- Claude 官方检测器 Adapter；没有配置官方端点时明确返回 `PROVIDER_UNAVAILABLE`。
- 基于 Hugging Face Transformers 的可选“已知密钥 SynthID Text”研究服务。
- PNG、JPEG、GIF、SVG、PDF 和 FFprobe 媒体元数据检查。
- 零宽字符、双向控制符、Tag 字符、Variation Selector 等隐藏 Unicode 检查。
- 防 SSRF 的公网 URL 扫描。
- GitHub Action、测试素材、自动化测试、Docker 和中英双语文档。

## 证据模型

| 层级 | 示例 | MarkProbe 可以得出的结论 |
|---|---|---|
| 密码学证据 | C2PA 签名、Claim、资产绑定 | 验证来源；只有出现受支持 AI 声明时才验证 AI 参与 |
| 密钥水印 | 官方厂商检测器，或完全匹配的本地 SynthID Profile/密钥 | 对应厂商或 Profile 很可能参与 |
| 元数据 | EXIF、PDF Info、工作流字段、隐藏 Unicode | 存在辅助信号，不能归因具体模型 |
| 启发式 | 可选统计分类器 | 弱提示，默认关闭 |

MarkProbe 不会把普通 AI 文本分类器冒充成 Claude、Gemini 或其他厂商的官方水印检测器。

## 最快运行方式：无需安装依赖

要求 Node.js 22 或更高版本。

### Windows 一键启动

直接双击 `start-web.cmd`，然后打开 `http://127.0.0.1:3210`。
命令行检测可运行 `markprobe.cmd doctor` 或 `markprobe.cmd scan <文件> --offline`。

### macOS / Linux

```bash
./markprobe doctor
./markprobe scan fixtures/media/ai-metadata.png --offline
npm start
```

### Windows

```bat
markprobe.cmd doctor
markprobe.cmd scan fixtures\media\ai-metadata.png --offline
npm start
```

启动后访问 `http://127.0.0.1:3210`。

便携版利用 Node 内置 TypeScript stripping。也可以编译为纯 JavaScript 便携目录：

```bash
node scripts/build-portable.mjs
```

## CLI

```bash
markprobe scan <文件路径或URL>
markprobe scan --text "在这里粘贴文本"
markprobe scan --stdin
markprobe c2pa inspect <文件>
markprobe c2pa verify <文件>
markprobe providers
markprobe doctor
markprobe report report.json --format html --out report.html
```

示例：

```bash
# 全部网络型检测器保持关闭
markprobe scan report.pdf --offline

# 导出可复现 JSON 报告
markprobe scan image.png --offline --json --out report.json

# 只有来源验证失效时才让 CI 失败
markprobe scan public/asset.png --offline --fail-on invalid-provenance

# 强制要求密钥水印 Provider 已配置
markprobe scan essay.txt --strict-providers
```

退出码：

| 代码 | 含义 |
|---:|---|
| 0 | 扫描完成，未触发指定策略 |
| 1 | `--fail-on` 策略被触发 |
| 2 | 运行错误 |
| 3 | 输入或命令参数无效 |
| 4 | `--strict-providers` 要求的 Provider 不可用 |

## C2PA Content Credentials

安装官方可选 SDK：

```bash
npm install
```

根项目已经固定 `@contentauth/c2pa-node` 版本。SDK 不可用时，MarkProbe 只能识别弱字节标记，绝不会显示“凭证有效”。它分别展示：

- Manifest 是否存在
- Claim/签名是否验证
- 资产绑定是否验证
- 签名者信任观察
- 是否出现生成式 AI 来源或动作声明

远程 Manifest 默认关闭：

```bash
markprobe scan asset.jpg --allow-remote-manifests
```

## Claude 水印 Adapter

只有拿到官方或获授权的检测端点后才配置：

```bash
set MARKPROBE_ANTHROPIC_DETECTOR_URL=https://detector.example/v1/detect
set MARKPROBE_ANTHROPIC_DETECTOR_TOKEN=...
set MARKPROBE_ANTHROPIC_DETECTOR_VERSION=official-version
```

未配置时 Adapter 返回 `unavailable`。它不会询问普通 Claude 聊天模型“这是不是你写的”，也不会拿第三方 AI 检测器替代官方水印检测器。

## 本地 SynthID Text 研究服务

可选 Python 服务只适用于配置、模型、Tokenizer、密钥完全已知的研究 Profile，**不能检测任意 Gemini 或 Claude 输出**。

```bash
python -m venv .venv
. .venv/bin/activate          # Windows：.venv\Scripts\activate
pip install -e "services/synthid[synthid,test]"
markprobe-synthid
```

随后：

```bash
set MARKPROBE_SYNTHID_URL=http://127.0.0.1:8127
markprobe scan essay.txt
```

安装模型依赖并具备模型权重后可以生成本地已知密钥水印文本。检测只有在配置匹配的训练后 Detector 和校准阈值时才会启用：

```bash
set MARKPROBE_SYNTHID_DETECTOR_MODEL=C:\path\to\matching-detector
set MARKPROBE_SYNTHID_THRESHOLD=0.817
```

公开开发密钥只用于测试和演示，不能用于生产归因。

## 测试与打包

```bash
npm run fixtures
npm test
npm run test:python
npm run demo:record
npm run social
npm run package:zip
```

## Docker

```bash
docker compose -f deploy/docker-compose.yml up --build
```

- 便携 Web/API：`http://127.0.0.1:3210`
- 可选 SynthID 服务：`http://127.0.0.1:8127`

## 隐私与安全

- CLI 和便携 Web 在 UI 开启 Offline 时不会联系外部 Provider。
- URL 扫描会拦截私网、回环、链路本地、多播、保留地址、云主机元数据地址，并重新检查每次跳转。
- 便携服务器在内存中处理上传内容，不把原文件写入磁盘。
- 部署公开 Fastify 服务时应放在请求大小限制与隔离 Worker/容器之后。
- 除非接受 Provider 的数据处理条款，否则不要把机密文本发送给水印检测端点。

公开部署前请阅读 [docs/threat-model.md](docs/threat-model.md) 和 [SECURITY.md](SECURITY.md)。

## 项目状态

`v1.0.0` 是一套证据优先的基础设施，不是万能检测器。便携 Web、CLI、元数据与 Unicode Adapter、安全 URL 验证、报告导出和所有降级行为都可以在无外部依赖时运行。官方 C2PA 验证需要可选 SDK；精确 SynthID 检测需要匹配的模型、Tokenizer、水印配置、Detector 与校准；Claude 检测需要官方或获授权的检测端点。

## 许可证

代码：Apache-2.0。项目自行生成的测试素材和宣传素材：CC0-1.0（另有说明除外）。
