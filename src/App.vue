<template>
  <div class="app-shell">
    <router-view v-slot="{ Component, route }">
      <transition
        mode="out-in"
        name="md3"
      >
        <component
          :is="Component"
          :key="route.path"
        />
      </transition>
    </router-view>
  </div>
</template>

<script setup>
</script>

<style>
.app-shell {
  min-height: 100dvh;
  background: #111111;
  color: rgba(255, 255, 255, 0.92);
}

.md3-enter-active,
.md3-leave-active {
  transition:
    opacity 0.26s cubic-bezier(0.4, 0, 0.2, 1),
    transform 0.26s cubic-bezier(0.4, 0, 0.2, 1);
}

.md3-enter-from {
  opacity: 0;
  transform: translateX(0.35vw);
}

.md3-leave-to {
  opacity: 0;
  transform: translateX(-0.35vw);
}

@media (prefers-reduced-motion: reduce) {
  .md3-enter-active,
  .md3-leave-active {
    transition: none;
  }
}
</style>
