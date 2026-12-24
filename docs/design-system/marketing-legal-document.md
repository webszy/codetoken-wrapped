# MarketingLegalDocument

隐私政策和服务条款共用的长文页面。包含品牌顶栏、更新日期、章节锚点、键盘可操作的目录及法务页脚。正文在服务端渲染。桌面端目录随滚动高亮，窄屏端可折叠。

源码位于 `app/components/marketing/LegalDocument.vue`。

| Prop | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `document` | `LegalDocument` | 是 | 标题、路径、SEO 描述、固定更新日期和章节数据。可选 `promises` 用于隐私承诺列表。 |

协议内容位于 `app/content/legal/`。章节 ID 用于公开锚点。修改现有标题时保留原 ID，避免中断已有链接。页面使用 `layout: false`，由组件提供页面结构。

```vue
<MarketingLegalDocument :document="privacyPolicy" />
```

Loading、Empty、Error 不适用于这个组件。
