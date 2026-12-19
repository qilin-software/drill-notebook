/**
 * 图片块对齐（FBK-*）：笔记本编辑器原先没有居中功能，缩小后的图片只能贴左边；
 * 这里验证左/中/右三档按钮能正确读取当前对齐状态、点击后请求对应的属性更新。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { NodeViewProps } from '@tiptap/react';

vi.mock('../../lib/attachments', () => ({
  attachmentContentUrl: (id: number) => Promise.resolve(`mock://attachment/${id}`)
}));

// NodeViewWrapper 在真实 Tiptap 编辑器之外渲染会因为缺少 NodeView 上下文而出问题；
// 这里只需要它的容器语义（className / children），换成一个纯包装元素即可独立测试 FileBlockNode 本身的逻辑。
vi.mock('@tiptap/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tiptap/react')>();
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 测试替身，形状由调用方决定
    NodeViewWrapper: (props: any) => <div className={props.className}>{props.children}</div>
  };
});

import { FileBlockNode } from './FileBlock';

function renderBlock(attrOverrides: Record<string, unknown> = {}): { updateAttributes: ReturnType<typeof vi.fn> } {
  const updateAttributes = vi.fn();
  const node = {
    attrs: {
      attachmentId: 1,
      fileName: 'photo.png',
      mimeType: 'image/png',
      fileSize: 1024,
      view: 'preview',
      width: 50,
      align: 'left',
      ...attrOverrides
    }
  };
  const props = {
    node,
    updateAttributes,
    selected: false,
    view: undefined,
    getPos: () => 0
  } as unknown as NodeViewProps;
  render(<FileBlockNode {...props} />);
  return { updateAttributes };
}

describe('图片块对齐', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('FBK-1: 默认（未设置过对齐）按左对齐显示，不带 align-center/align-right class', () => {
    renderBlock({ align: undefined });
    const figure = document.querySelector('.file-image-figure');
    expect(figure).not.toBeNull();
    expect(figure?.className).not.toMatch(/align-center/);
    expect(figure?.className).not.toMatch(/align-right/);
  });

  it('FBK-2: 点击"居中"会请求把 align 更新为 center', () => {
    const { updateAttributes } = renderBlock({ align: 'left' });
    fireEvent.click(screen.getByTitle('居中'));
    expect(updateAttributes).toHaveBeenCalledWith({ align: 'center' });
  });

  it('FBK-3: 点击"右对齐"会请求把 align 更新为 right', () => {
    const { updateAttributes } = renderBlock({ align: 'left' });
    fireEvent.click(screen.getByTitle('右对齐'));
    expect(updateAttributes).toHaveBeenCalledWith({ align: 'right' });
  });

  it('FBK-4: 已经是 center 时，容器带上 align-center class，且"居中"按钮处于按下态', () => {
    renderBlock({ align: 'center' });
    const figure = document.querySelector('.file-image-figure');
    expect(figure?.className).toMatch(/align-center/);
    expect(screen.getByTitle('居中').getAttribute('aria-pressed')).toBe('true');
  });

  it('FBK-5: 已经是 right 时，容器带上 align-right class', () => {
    renderBlock({ align: 'right' });
    const figure = document.querySelector('.file-image-figure');
    expect(figure?.className).toMatch(/align-right/);
  });
});
