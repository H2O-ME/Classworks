<template>
  <AppDialog
    :open="modelValue"
    :title="title"
    size="lg"
    full
    draggable
    @update:open="onOpenChange"
  >
    <div class="editor-well">
      <Textarea
        ref="inputRef"
        v-model="content"
        class="editor-textarea"
        :placeholder="copy.placeholder"
        @keydown.ctrl.enter.prevent="persistAndClose"
      />
      <div class="editor-tools">
        <!-- 换行键：手表/小屏的键盘常常没有回车，或者回车被输入法当成「完成」，给一个不依赖键盘的换行入口 -->
        <Button
          variant="outline"
          class="tool-chip"
          aria-label="换行"
          @click="insertAtCursor('\n')"
        >
          <i-mdi-keyboard-return class="tool-chip-icon" />
          <span>{{ copy.newLine }}</span>
        </Button>
        <!-- 读不了剪贴板的环境（部分手表 WebView）不摆一个按了没反应的键，长按输入框即可粘贴 -->
        <Button
          v-if="canPaste"
          variant="outline"
          class="tool-chip"
          aria-label="粘贴"
          @click="pasteFromClipboard"
        >
          <i-mdi-content-paste class="tool-chip-icon" />
          <span>{{ copy.paste }}</span>
        </Button>
      </div>
    </div>

    <template #footer>
      <Button
        class="dialog-btn-solid"
        title="Ctrl+Enter"
        @click="persistAndClose"
      >
        {{ copy.save }}
      </Button>
    </template>
  </AppDialog>
</template>

<script setup>
import { nextTick, ref, watch } from "vue";
import AppDialog from "@/components/AppDialog.vue";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const copy = {
  save: "保存并关闭",
  placeholder: "输入作业内容，每行一项会更清晰。",
  newLine: "换行",
  paste: "粘贴",
};

const props = defineProps({
  modelValue: { type: Boolean, required: true },
  title: { type: String, required: true },
  initialContent: { type: String, default: "" },
});
const emit = defineEmits(["update:modelValue", "save"]);

const inputRef = ref(null);
const content = ref("");
const canPaste = Boolean(navigator.clipboard?.readText);
let dirty = false;

// ESC / 点遮罩 / 关闭键：Dialog 的关闭回调统一走这里，有未保存修改就落一版
function onOpenChange(open) {
  if (open) return;
  closeDialog();
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) {
      content.value = props.initialContent;
      dirty = false;
      nextTick(() => inputRef.value?.focus());
    } else if (dirty) {
      // 关窗时若有未保存修改，兜底落一版，未保存修改不丢
      emit("save", { content: draft() });
      dirty = false;
    }
  },
);

watch(content, (value) => {
  dirty = value !== props.initialContent;
});

// 个别输入法会插入 \r 或 \r\n：统一成 \n，否则看板按 \n 切行时整段粘成一行（看起来像「换行没生效」）
const draft = () => content.value.trim().replace(/\r\n?/g, "\n");

// 有未保存修改就落一版（ESC / 遮罩 / 关闭键的关闭路径）
function closeDialog() {
  if (dirty) {
    emit("save", { content: draft() });
    dirty = false;
  }
  emit("update:modelValue", false);
}

// $emit 不返回 Promise：父组件的异步保存在后台继续，这里直接关窗（失败有 toast 兜底）
function persistAndClose() {
  emit("save", { content: draft() });
  dirty = false;
  emit("update:modelValue", false);
}

async function pasteFromClipboard() {
  try {
    const text = await navigator.clipboard.readText();
    if (text) insertAtCursor(text);
  } catch (error) {
    console.warn("读取剪贴板失败:", error);
  }
}

function insertAtCursor(text) {
  // Textarea 是 shadcn 组件，$el 才是真实 textarea 节点
  const textarea = inputRef.value?.$el ?? inputRef.value;
  if (!textarea) {
    content.value += text;
    return;
  }
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  content.value = content.value.slice(0, start) + text + content.value.slice(end);
  nextTick(() => {
    textarea.focus();
    textarea.setSelectionRange(start + text.length, start + text.length);
  });
}
</script>

<style scoped>
/* 编辑井：一整块浅凹面承载输入，换行/粘贴浮在右下角 */
.editor-well {
  position: relative;
  height: clamp(13.75rem, 36vh, 23.75rem);
  padding: 0.25rem;
  border: 1px solid rgba(255, 255, 255, 0.05);
  border-radius: 0.75rem;
  background: #1a1a1a;
  transition: border-color 0.2s ease;
}

.editor-well:focus-within {
  border-color: rgba(var(--brand-rgb), 0.28);
}

/*
 * 窄屏铺满（AppDialog 的 full 态）：编辑井撑满正文区。最小高度只留 3rem ——
 * 踩过的坑：以前写死 13.75rem，手表上加上标题栏已经超过整块屏幕，编辑区溢出盖住页脚，
 * 「保存并关闭」就在那里却点不到。
 * 注意 :global() 必须包住整个选择器，写成 :global(.a) .b 会被整条替换成 .a。
 */
:global(.dialog-surface-full .editor-well) {
  height: auto;
  min-height: 3rem;
  flex: 1 1 auto;
}

.editor-well .editor-textarea {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 0;
  /* 底部留出浮层键一行的高度，末行不被遮 */
  padding: 1rem 1.125rem 3.5rem;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: #f2f2f2;
  font: inherit;
  /* 固定字号：编辑在近处进行，小于看板展示字号，不跟随缩放设置 */
  font-size: 0.9375rem;
  line-height: 1.8;
  caret-color: rgb(var(--brand-rgb));
  outline: none;
  resize: none;
  box-shadow: none;
}

.editor-well .editor-textarea:focus-visible {
  outline: none;
  box-shadow: none;
  border: 0;
}

.editor-well .editor-textarea::placeholder {
  color: rgba(255, 255, 255, 0.3);
}

.editor-tools {
  position: absolute;
  right: 0.75rem;
  bottom: 0.75rem;
  z-index: 1;
  display: flex;
  gap: 0.375rem;
}

/* 换行 / 粘贴：编辑井右下角的浮层键，不占底部操作区。原版用 blur 毛玻璃，改纯色 */
.editor-well .tool-chip {
  display: inline-flex;
  height: auto;
  align-items: center;
  gap: 0.375rem;
  min-height: 2.4rem;
  padding: 0 0.75rem;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 0.5rem;
  background: rgba(23, 23, 23, 0.96);
  color: rgba(255, 255, 255, 0.82);
  font-family: inherit;
  font-size: 0.7813rem;
  font-weight: 700;
  box-shadow: none;
  transition: background-color 0.18s ease, border-color 0.18s ease;
}

.editor-well .tool-chip:hover {
  border-color: rgba(255, 255, 255, 0.22);
  background: rgba(38, 38, 38, 0.96);
  color: rgba(255, 255, 255, 0.82);
}

.tool-chip-icon {
  width: 1rem;
  height: 1rem;
}

/* 矮屏（手表，或横屏手机弹出键盘后）：编辑区只剩几十像素，浮层键收成纯图标，少遮正文 */
@media (max-height: 24rem) {
  .editor-well .tool-chip {
    justify-content: center;
    width: 2.4rem;
    padding: 0;
  }

  .editor-well .tool-chip span {
    display: none;
  }
}
</style>
