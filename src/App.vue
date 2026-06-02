<template>
  <div class="min-h-screen bg-gray-100 text-gray-900">
    <header class="h-14 bg-slate-900 px-6 text-white flex items-center justify-between">
      <h1 class="text-lg font-semibold">算网安全平台</h1>
      <span class="text-sm opacity-80">可信算力节点管理</span>
    </header>
    <div class="flex min-h-[calc(100vh-56px)]">
      <aside :class="['bg-slate-800 text-white transition-all', collapsed ? 'w-16' : 'w-56']">
        <button class="w-full h-12 text-sm border-b border-slate-700 hover:bg-slate-700" @click="collapsed = !collapsed">
          {{ collapsed ? '展开' : '收起' }}
        </button>
        <nav class="p-2">
          <div class="rounded bg-slate-700 px-3 py-2 text-sm">{{ collapsed ? '节点' : '可信算力节点管理' }}</div>
        </nav>
      </aside>
      <main class="flex-1 p-6">
        <div class="mb-4 text-sm text-gray-600">首页 / 可信算力节点管理</div>
        <RouterView />
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue';

const collapsed = ref(false);
</script>
