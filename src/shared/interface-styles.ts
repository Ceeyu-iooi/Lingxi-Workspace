/** Material changes the surfaces and grouping, not the semantic colour preset. */
export const interfaceStyles = [
  { id: "classic", label: "经典", caption: "细描边 · 均衡留白" },
  { id: "brutalist", label: "新粗野主义", caption: "硬边框 · 错位投影" },
  { id: "glass", label: "玻璃拟态", caption: "柔光底色 · 半透面板" },
  { id: "bento", label: "便当网格", caption: "分区卡片 · 自适应网格" },
] as const;
export type InterfaceStyle = typeof interfaceStyles[number]["id"];
export function interfaceStyle(value: unknown): InterfaceStyle {
  return interfaceStyles.find(option => option.id === value)?.id ?? "classic";
}
