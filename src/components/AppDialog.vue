<template>
  <Dialog
    :open="open"
    @update:open="emit('update:open', $event)"
  >
    <DialogContent :class="{ 'dialog-surface-full': isFull }">
      <div
        ref="card"
        class="app-dialog"
        :class="[`app-dialog-${size}`, { 'app-dialog-full': isFull, 'app-dialog-draggable': draggable }]"
      >
        <header
          class="app-dialog-header"
          :title="draggable ? '拖动可移动' : undefined"
          @pointerdown="startDrag"
        >
          <DialogTitle class="app-dialog-title">
            {{ title }}
          </DialogTitle>
          <Button
            variant="ghost"
            size="icon"
            class="app-dialog-close"
            aria-label="关闭"
            @click="emit('update:open', false)"
          >
            <i-mdi-close class="app-dialog-close-icon" />
          </Button>
        </header>

        <div class="app-dialog-body">
          <slot />
        </div>

        <div
          v-if="$slots.footer"
          class="app-dialog-footer"
        >
          <slot name="footer" />
        </div>
      </div>
    </DialogContent>
  </Dialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

// 全站唯一的弹窗壳：外观、标题栏、关闭键、页脚布局只在这里定义一次。
// 复制确认 / 随机点名 / 作业编辑器都用它，页脚按钮用 .dialog-btn-solid / .dialog-btn-ghost（index.css）。
const props = defineProps({
  open: { type: Boolean, required: true },
  title: { type: String, required: true },
  // 内容宽度档位：sm 确认框 / md 点名 / lg 编辑器
  size: { type: String, default: "md" },
  // 窄屏铺满整屏：给要长时间输入的弹窗（编辑器）用
  full: { type: Boolean, default: false },
  // 标题栏可拖动移动弹窗（仅桌面）
  draggable: { type: Boolean, default: false },
});
const emit = defineEmits(["update:open"]);

const card = ref(null);
const narrow = ref(window.innerWidth < 600);
const isFull = computed(() => props.full && narrow.value);

function updateNarrow() {
  narrow.value = window.innerWidth < 600;
}

// 每次打开都回到居中位置：清掉上次拖拽残留的内联 transform
watch(
  () => props.open,
  (open) => {
    if (open) nextTick(() => card.value?.style.removeProperty("transform"));
  },
);

let drag = null;

// 解析 "matrix(a,b,c,d,tx,ty)" 的平移分量；transform 为空/无效时按 0,0 处理
function parseTransform(transform) {
  const matched = /matrix\([^)]*\)/.exec(transform || "");
  if (!matched) return { x: 0, y: 0 };
  const parts = matched[0].replace(/^matrix\(|\)$/g, "").split(",").map(Number);
  return { x: parts[4] || 0, y: parts[5] || 0 };
}

// 拖拽移动弹窗：基于初始 transform 累加位移，标题栏按下即可拖动。
// 承接层用 flex 居中而不是 transform，所以 transform 整个留给拖拽（见 index.css 的 .dialog-surface）。
function startDrag(event) {
  if (!props.draggable || isFull.value || event.button !== 0) return;
  const element = card.value;
  if (!element) return;
  const base = parseTransform(window.getComputedStyle(element).transform);
  drag = { element, startX: event.clientX, startY: event.clientY, baseX: base.x, baseY: base.y };
  window.addEventListener("pointermove", onDrag);
  window.addEventListener("pointerup", endDrag);
  event.preventDefault();
}

function onDrag(event) {
  if (!drag) return;
  const { element, startX, startY, baseX, baseY } = drag;
  element.style.transform = `translate(${baseX + event.clientX - startX}px, ${baseY + event.clientY - startY}px)`;
}

function endDrag() {
  if (!drag) return;
  drag = null;
  window.removeEventListener("pointermove", onDrag);
  window.removeEventListener("pointerup", endDrag);
}

onMounted(() => window.addEventListener("resize", updateNarrow));
onBeforeUnmount(() => {
  endDrag();
  window.removeEventListener("resize", updateNarrow);
});
</script>

<style scoped>
.app-dialog {
  display: flex;
  width: 92%;
  max-width: var(--dialog-max);
  /*
   * 不超过弹窗层：手机上键盘弹出后弹窗层会变矮（见 .dialog-surface），这时正文在内部滚动，
   * 标题栏与页脚始终留在可视区。踩过的坑：编辑区带最小高度又没裁切，在手表上溢出后
   * 整个盖住页脚 —— 「保存」就在那里，却怎么都点不到。
   */
  max-height: 100%;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 0.75rem;
  background: var(--surface-overlay);
  box-shadow: 0 1.5rem 3.5rem rgba(0, 0, 0, 0.32);
}

.app-dialog-sm {
  --dialog-max: 26.25rem;
}

.app-dialog-md {
  --dialog-max: 40rem;
}

.app-dialog-lg {
  --dialog-max: 45rem;
}

.app-dialog-header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.5rem 0.5rem 1.25rem;
  user-select: none;
}

.app-dialog-draggable .app-dialog-header {
  cursor: grab;
}

.app-dialog-draggable .app-dialog-header:active {
  cursor: grabbing;
}

.app-dialog-title {
  position: relative;
  min-width: 0;
  padding-left: 0.75rem;
  color: #f1f1f1;
  font-size: 1.0625rem;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: normal;
}

/* 标题竖条：全站弹窗的统一标识，用强调色 */
.app-dialog-title::before {
  content: "";
  position: absolute;
  left: 0;
  top: 50%;
  width: 0.25rem;
  height: 1rem;
  border-radius: 0.1875rem;
  background: rgb(var(--brand-rgb));
  transform: translateY(-50%);
}

.app-dialog-close {
  width: 2.4rem;
  height: 2.4rem;
  min-width: 2.4rem;
  flex: 0 0 auto;
  padding: 0;
  border: 0;
  border-radius: 0.5rem;
  background: transparent;
  color: rgba(255, 255, 255, 0.6);
  box-shadow: none;
}

.app-dialog-close:hover {
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.9);
}

.app-dialog-close-icon {
  width: 1.25rem;
  height: 1.25rem;
}

.app-dialog-body {
  min-height: 0;
  flex: 1 1 auto;
  padding: 0.125rem 1.25rem 1.25rem;
  overflow: auto;
}

.app-dialog-footer {
  display: flex;
  flex: 0 0 auto;
  justify-content: flex-end;
  gap: 0.625rem;
  padding: 0.75rem 1.25rem 1rem;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

/* 窄屏铺满：去掉边距与圆角，正文区撑开交给内容（编辑器的编辑井 flex: 1） */
.app-dialog-full {
  width: 100%;
  max-width: none;
  height: 100%;
  border: 0;
  border-radius: 0;
}

.app-dialog-full .app-dialog-body {
  display: flex;
  flex-direction: column;
}

@media (max-width: 600px) {
  /* 手机：页脚按钮通栏等分，整行都是触控热区 */
  .app-dialog-footer :deep(button) {
    flex: 1 1 0;
  }
}

/* 手表/极窄屏，以及横屏手机弹出键盘后：纵向空间金贵，标题栏和页脚都收紧 */
@media (max-width: 380px), (max-height: 24rem) {
  .app-dialog-header {
    padding: 0.375rem 0.5rem 0.375rem 1rem;
  }

  .app-dialog-body {
    padding: 0 0.875rem 0.875rem;
  }

  .app-dialog-footer {
    padding: 0.5rem 0.875rem;
  }

  .app-dialog-footer :deep(button) {
    min-height: 2.4rem;
  }
}
</style>
