/**
 * Copyright (c) Microsoft Corporation.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// Wire format for the store; binary values are base64-encoded.
export type ClipboardEntry = { type: string, value: string, base64?: boolean };

export type BindingPayload = { action: 'read' } | { action: 'write', items: ClipboardEntry[] };

type GlobalThis = typeof globalThis;

const kBindingName = '__pwClipboardBinding';

export function inject(globalThis: GlobalThis) {
  if ((globalThis as any).__pwClipboardInstalled)
    return;

  function defineHidden(obj: any, name: string, value: any) {
    Object.defineProperty(obj, name, { configurable: true, value });
  }
  defineHidden(globalThis, '__pwClipboardInstalled', true);

  const binding = (globalThis as any)[kBindingName] as ((payload: BindingPayload) => Promise<ClipboardEntry[]>) | undefined;
  const ClipboardItemCtor: any = (globalThis as any).ClipboardItem;

  function read() {
    return binding?.({ action: 'read' }) ?? Promise.resolve([]);
  }

  function write(items: ClipboardEntry[]) {
    return binding?.({ action: 'write', items }) ?? Promise.resolve([]);
  }

  let mirror: ClipboardEntry[] = [];
  void read().then(items => {
    mirror = items;
  });
  defineHidden(globalThis, '__pwClipboardSet', (items: ClipboardEntry[]) => {
    mirror = items;
  });

  function valueOf(items: ClipboardEntry[], type: string) {
    return items.find(item => item.type === type)?.value ?? '';
  }

  function setStore(items: ClipboardEntry[]) {
    mirror = items;
    return write(items);
  }

  function entriesToDataTransfer(items: ClipboardEntry[]) {
    const dataTransfer = new globalThis.DataTransfer();
    for (const item of items) {
      if (item.base64)
        dataTransfer.items.add(new globalThis.File([Uint8Array.from(globalThis.atob(item.value), c => c.charCodeAt(0))], 'clipboard', { type: item.type }));
      else
        dataTransfer.setData(item.type, item.value);
    }
    return dataTransfer;
  }

  function dataTransferToEntries(dataTransfer: DataTransfer): ClipboardEntry[] {
    return [...dataTransfer.types].filter(type => type !== 'Files').map(type => ({ type, value: dataTransfer.getData(type) }));
  }

  // Selections inside form controls are not part of the document selection.
  function activeFormControl(): HTMLInputElement | HTMLTextAreaElement | null {
    const active = globalThis.document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
    if ((active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA') && active.selectionStart !== active.selectionEnd)
      return active;
    return null;
  }

  function captureSelection() {
    const control = activeFormControl();
    if (control) {
      void setStore([{ type: 'text/plain', value: control.value.slice(control.selectionStart ?? 0, control.selectionEnd ?? 0) }]);
      return;
    }
    const selection = globalThis.document.getSelection();
    const container = globalThis.document.createElement('div');
    for (let i = 0; i < (selection?.rangeCount ?? 0); i++)
      container.appendChild(selection!.getRangeAt(i).cloneContents());
    void setStore([
      { type: 'text/plain', value: selection?.toString() ?? '' },
      { type: 'text/html', value: container.innerHTML },
    ]);
  }

  function deleteSelection() {
    const control = activeFormControl();
    if (control) {
      const start = control.selectionStart ?? 0;
      const end = control.selectionEnd ?? 0;
      control.value = control.value.slice(0, start) + control.value.slice(end);
      control.setSelectionRange(start, start);
      control.dispatchEvent(new globalThis.InputEvent('input', { bubbles: true, inputType: 'deleteByCut' }));
      return;
    }
    globalThis.document.getSelection()?.deleteFromDocument();
  }

  function insertClipboard(target: any) {
    if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') {
      const text = valueOf(mirror, 'text/plain');
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      target.value = target.value.slice(0, start) + text + target.value.slice(end);
      // Non-text inputs (number, email, ...) expose a null selectionStart and throw on setSelectionRange.
      if (target.selectionStart !== null)
        target.setSelectionRange(start + text.length, start + text.length);
      target.dispatchEvent(new globalThis.InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
    } else {
      const selection = globalThis.document.getSelection();
      if (!selection?.rangeCount)
        return;
      const host = target?.closest?.('[contenteditable]') || target;
      const text = valueOf(mirror, 'text/plain');
      const html = valueOf(mirror, 'text/html');
      // contenteditable editors may cancel the paste via beforeinput.
      if (host?.dispatchEvent(new globalThis.InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        composed: true,
        inputType: 'insertFromPaste',
        data: html ? null : text,
      })) === false)
        return;
      const range = selection.getRangeAt(0);
      range.deleteContents();
      range.insertNode(html ? range.createContextualFragment(html) : globalThis.document.createTextNode(text));
      range.collapse(false);
      host?.dispatchEvent(new globalThis.InputEvent('input', { bubbles: true, composed: true, inputType: 'insertFromPaste' }));
    }
  }

  // Fire a real ClipboardEvent so page handlers can read/override clipboardData; the synthetic event is untrusted, so the isTrusted-guarded native listeners skip it (no recursion).
  function dispatchCopy(target: any, cut: boolean) {
    const event = new globalThis.ClipboardEvent(cut ? 'cut' : 'copy', { clipboardData: new globalThis.DataTransfer(), bubbles: true, cancelable: true, composed: true });
    if (target?.dispatchEvent(event) === false) {
      if (event.clipboardData?.types.length)
        void setStore(dataTransferToEntries(event.clipboardData));
      return;
    }
    captureSelection();
    if (cut)
      deleteSelection();
  }

  function dispatchPaste(target: any, items: ClipboardEntry[]) {
    const event = new globalThis.ClipboardEvent('paste', { clipboardData: entriesToDataTransfer(items), bubbles: true, cancelable: true, composed: true });
    if (target?.dispatchEvent(event))
      insertClipboard(target);
  }

  const clipboard = Object.assign(new globalThis.EventTarget(), {
    async writeText(text: string) {
      await setStore([{ type: 'text/plain', value: String(text) }]);
    },
    async readText() {
      mirror = await read();
      return valueOf(mirror, 'text/plain');
    },
    async write(clipboardItems: ClipboardItem[]) {
      const items: ClipboardEntry[] = [];
      for (const item of clipboardItems) {
        for (const type of item.types) {
          if (ClipboardItemCtor.supports?.(type) === false)
            throw new globalThis.DOMException('Type ' + type + ' not supported on write.', 'NotAllowedError');
          const blob = await item.getType(type);
          if (type.startsWith('text/')) {
            items.push({ type, value: await blob.text() });
          } else {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            const binary = Array.from(bytes, b => String.fromCharCode(b)).join('');
            items.push({ type, value: globalThis.btoa(binary), base64: true });
          }
        }
      }
      await setStore(items);
    },
    async read() {
      mirror = await read();
      if (!mirror.length)
        return [];
      const parts: Record<string, Blob> = {};
      for (const item of mirror)
        parts[item.type] = new globalThis.Blob([item.base64 ? Uint8Array.from(globalThis.atob(item.value), c => c.charCodeAt(0)) : item.value], { type: item.type });
      return [new ClipboardItemCtor(parts)];
    },
  });
  // Only redirect where the browser already exposes it, so feature-detection still works.
  if (globalThis.navigator.clipboard)
    Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, get: () => clipboard });

  const originalExecCommand = globalThis.document.execCommand.bind(globalThis.document);
  (globalThis.document as any).execCommand = function(commandId: string, showUI?: boolean, value?: string) {
    const command = String(commandId).toLowerCase();
    if (command === 'copy' || command === 'cut') {
      const selection = globalThis.document.getSelection();
      const hasSelection = !!activeFormControl() || (!!selection && !selection.isCollapsed);
      if (!globalThis.document.queryCommandSupported(command) || !hasSelection)
        return false;
      dispatchCopy(globalThis.document.activeElement, command === 'cut');
      return true;
    }
    if (command === 'paste') {
      const target = globalThis.document.activeElement as HTMLElement | null;
      if (!globalThis.document.queryCommandSupported('paste') || !target || (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA' && !target.isContentEditable))
        return false;
      dispatchPaste(target, mirror);
      return true;
    }
    return originalExecCommand(commandId, showUI, value);
  };

  // Capture-phase listeners; document.open() (page.setContent()) tears them down, so this doesn't survive setContent.
  globalThis.addEventListener('copy', e => {
    if (!e.isTrusted)
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dispatchCopy(e.target, false);
  }, { capture: true });
  globalThis.addEventListener('cut', e => {
    if (!e.isTrusted)
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dispatchCopy(e.target, true);
  }, { capture: true });
  globalThis.addEventListener('paste', e => {
    if (!e.isTrusted)
      return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const target = e.target;
    void read().then(items => {
      mirror = items;
      dispatchPaste(target, items);
    });
  }, { capture: true });
}
