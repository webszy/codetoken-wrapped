# MarketingLegalLinks

首页和协议页共用的隐私政策、使用条款导航。桌面端固定在视口右下角，宽度小于 768px 时改为贴底的单行横条，高度为 40px 加底部安全区。将组件放在带有透视或变换效果的容器外，避免改变固定定位的参考区域。

```vue
<MarketingLegalLinks />
```

首页首次访问会显示可关闭的 Analytics cookies 提示。Allow 和 Decline 会记住当前浏览器的选择，关闭不代表授权。首页、隐私政策和使用条款页均可通过 Cookie settings 重新选择。浏览器启用 Do Not Track 或 Global Privacy Control 时不主动提示，也不启用统计。

Loading、Empty、Error 不适用于此导航。
