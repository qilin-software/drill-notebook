import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { MathInlineNode, MathNode } from './MathNode';
import { MermaidNode } from './MermaidNode';
import { MarkdownBlockNode } from './MarkdownBlock';
import { QuestionBlock } from './QuestionBlock';
import { FileBlockNode } from './FileBlock';
import { VideoBlockNode } from './VideoBlock';

export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ latex: { default: 'E=mc^2' } }),
  parseHTML: () => [{ tag: 'div[data-math-block]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-math-block': '' })],
  renderText: ({ node }) => `$$${String(node.attrs.latex ?? '')}$$`,
  addNodeView: () => ReactNodeViewRenderer(MathNode),
  addInputRules: () => [new InputRule({
    find: /\$\$([^$\n]+)\$\$$/,
    handler: ({ state, range, match }) => {
      const latex = match[1]?.trim();
      if (latex) state.tr.replaceWith(range.from, range.to, state.schema.nodes.mathBlock.create({ latex }));
    }
  })]
});

export const MathInline = Node.create({
  name: 'mathInline',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ latex: { default: 'E=mc^2' } }),
  parseHTML: () => [{ tag: 'span[data-math-inline]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-math-inline': '' })],
  renderText: ({ node }) => `$${String(node.attrs.latex ?? '')}$`,
  addNodeView: () => ReactNodeViewRenderer(MathInlineNode),
  addInputRules: () => [new InputRule({
    find: /(?<!\$)\$([^$\n]+)\$$/,
    handler: ({ state, range, match }) => {
      const latex = match[1]?.trim();
      if (latex) state.tr.replaceWith(range.from, range.to, state.schema.nodes.mathInline.create({ latex }));
    }
  })]
});

export const MermaidBlock = Node.create({
  name: 'mermaidBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ code: { default: 'graph TD; A-->B' } }),
  parseHTML: () => [{ tag: 'div[data-mermaid-block]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-mermaid-block': '' })],
  addNodeView: () => ReactNodeViewRenderer(MermaidNode)
});

export const MarkdownBlock = Node.create({
  name: 'markdownBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ markdown: { default: '# 学习记录\n\n在这里编辑 Markdown 和 $E=mc^2$。\n' } }),
  parseHTML: () => [{ tag: 'div[data-markdown-block]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-markdown-block': '' })],
  addNodeView: () => ReactNodeViewRenderer(MarkdownBlockNode)
});

export const QuestionBlockNode = Node.create({
  name: 'questionBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ questionId: { default: null }, snapshot: { default: {} } }),
  parseHTML: () => [{ tag: 'div[data-question-block]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-question-block': '' })],
  addNodeView: () => ReactNodeViewRenderer(QuestionBlock)
});

export const FileBlock = Node.create({
  name: 'fileBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    attachmentId: { default: null },
    fileName: { default: '' },
    mimeType: { default: 'application/octet-stream' },
    fileSize: { default: 0 },
    view: { default: 'download' },
    // 仅图片块使用：显示宽度占正文栏的百分比；null 为原始尺寸。
    width: { default: null },
    // 仅图片块使用：图片在正文栏内的对齐方式（笔记本编辑器原先没有居中功能）。
    align: { default: 'left' }
  }),
  parseHTML: () => [{ tag: 'div[data-file-block]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-file-block': '' })],
  addNodeView: () => ReactNodeViewRenderer(FileBlockNode)
});

export const VideoBlock = Node.create({
  name: 'videoBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({
    videoType: { default: 'url' },
    url: { default: null },
    attachmentId: { default: null },
    title: { default: '' },
    view: { default: 'link' }
  }),
  parseHTML: () => [{ tag: 'div[data-video-block]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-video-block': '' })],
  addNodeView: () => ReactNodeViewRenderer(VideoBlockNode)
});
