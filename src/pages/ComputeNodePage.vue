<template>
  <section class="rounded bg-white p-6 shadow-sm">
    <h2 class="mb-4 text-lg font-semibold">可信算力节点管理</h2>

    <div class="mb-4 grid grid-cols-4 gap-3">
      <input v-model.trim="filterForm.name" class="rounded border px-3 py-2 text-sm" placeholder="节点名称" />
      <select v-model="filterForm.pool_code" class="rounded border px-3 py-2 text-sm">
        <option value="">所属资源池</option>
        <option v-for="pool in store.pools" :key="pool.pool_code" :value="pool.pool_code">{{ pool.pool_name }}</option>
      </select>
      <select v-model.number="filterForm.device_type" class="rounded border px-3 py-2 text-sm">
        <option :value="0">设备形态</option>
        <option v-for="(label, value) in deviceTypeLabels" :key="value" :value="Number(value)">{{ label }}</option>
      </select>
      <div class="flex gap-2">
        <button class="rounded bg-blue-600 px-3 py-2 text-sm text-white" @click="search">查询</button>
        <button class="rounded border px-3 py-2 text-sm" @click="resetFilters">重置</button>
      </div>
    </div>

    <div class="mb-4 flex gap-2">
      <button class="rounded bg-blue-600 px-3 py-2 text-sm text-white" @click="openCreate">新增</button>
      <button class="rounded border px-3 py-2 text-sm" :disabled="selectedIds.length === 0" @click="batchDelete">批量删除</button>
      <button class="rounded border px-3 py-2 text-sm" @click="importVisible = true">导入</button>
    </div>

    <div class="overflow-auto border">
      <table class="min-w-full text-left text-sm">
        <thead class="bg-gray-100">
          <tr>
            <th class="w-10 px-3 py-2"><input type="checkbox" :checked="isAllSelected" @change="toggleSelectAll" /></th>
            <th class="px-3 py-2">节点名称</th>
            <th class="px-3 py-2">私网地址</th>
            <th class="px-3 py-2">所属资源池</th>
            <th class="px-3 py-2">设备形态</th>
            <th class="px-3 py-2">CPU厂商</th>
            <th class="px-3 py-2">可信支持类型</th>
            <th class="px-3 py-2">机密支持类型</th>
            <th class="px-3 py-2">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="node in store.nodes" :key="node.id" class="border-t">
            <td class="px-3 py-2"><input v-model="selectedIds" type="checkbox" :value="node.id" /></td>
            <td class="px-3 py-2">{{ node.name }}</td>
            <td class="px-3 py-2">{{ node.private_ip }}</td>
            <td class="px-3 py-2">{{ node.pool_name || store.poolMap.get(node.pool_code) || node.pool_code }}</td>
            <td class="px-3 py-2">{{ deviceTypeLabels[node.device_type] || node.device_type }}</td>
            <td class="px-3 py-2">{{ cpuVendorLabels[node.cpu_vendor] || node.cpu_vendor }}</td>
            <td class="px-3 py-2">
              <div class="flex flex-wrap gap-1">
                <span
                  v-for="label in labelsByValues(node.trusted_types, trustedTypeLabels)"
                  :key="label"
                  class="rounded bg-blue-50 px-2 py-1 text-xs text-blue-600"
                >
                  {{ label }}
                </span>
              </div>
            </td>
            <td class="px-3 py-2">
              <div class="flex flex-wrap gap-1">
                <span
                  v-for="label in labelsByValues(node.tee_types, teeTypeLabels)"
                  :key="label"
                  class="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-600"
                >
                  {{ label }}
                </span>
              </div>
            </td>
            <td class="px-3 py-2">
              <div class="flex gap-2">
                <button class="text-blue-600" @click="openEdit(node)">编辑</button>
                <button class="text-red-600" @click="removeNode(node.id)">删除</button>
              </div>
            </td>
          </tr>
          <tr v-if="store.nodes.length === 0">
            <td colspan="9" class="px-3 py-6 text-center text-gray-500">暂无数据</td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="errorText" class="mt-3 text-sm text-red-600">{{ errorText }}</p>

    <NodeFormModal
      :visible="formVisible"
      :pools="store.pools"
      :initial="editingNode"
      @close="formVisible = false"
      @save="onSave"
    />

    <NodeImportModal :visible="importVisible" :pools="store.pools" @close="importVisible = false" @imported="onImport" />
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';

import NodeFormModal from '@/components/NodeFormModal.vue';
import NodeImportModal from '@/components/NodeImportModal.vue';
import { useComputeNodeStore } from '@/stores/computeNode';
import type { ComputeNode, ComputeNodePayload } from '@/types/computeNode';
import { cpuVendorLabels, deviceTypeLabels, teeTypeLabels, trustedTypeLabels } from '@/types/computeNode';
import { labelsByValues } from '@/utils/mappings';

const store = useComputeNodeStore();

const filterForm = reactive({
  name: '',
  pool_code: '',
  device_type: 0,
});

const selectedIds = ref<number[]>([]);
const formVisible = ref(false);
const importVisible = ref(false);
const editingNode = ref<ComputeNode | undefined>(undefined);
const errorText = ref('');

const isAllSelected = computed(() => store.nodes.length > 0 && selectedIds.value.length === store.nodes.length);

onMounted(async () => {
  await store.loadPools();
  await search();
});

async function search() {
  errorText.value = '';
  selectedIds.value = [];
  store.filters = {
    name: filterForm.name || undefined,
    pool_code: filterForm.pool_code || undefined,
    device_type: filterForm.device_type || undefined,
  };
  try {
    await store.loadNodes();
  } catch (error) {
    errorText.value = (error as Error).message;
  }
}

function resetFilters() {
  filterForm.name = '';
  filterForm.pool_code = '';
  filterForm.device_type = 0;
  void search();
}

function openCreate() {
  editingNode.value = undefined;
  formVisible.value = true;
}

function openEdit(node: ComputeNode) {
  editingNode.value = node;
  formVisible.value = true;
}

async function onSave(payload: ComputeNodePayload, id?: number) {
  errorText.value = '';
  try {
    await store.saveNode(payload, id);
    formVisible.value = false;
  } catch (error) {
    errorText.value = (error as Error).message;
  }
}

async function removeNode(id: number) {
  if (!window.confirm('确认删除该节点吗？')) {
    return;
  }
  errorText.value = '';
  try {
    await store.removeNode(id);
    selectedIds.value = selectedIds.value.filter((item) => item !== id);
  } catch (error) {
    errorText.value = (error as Error).message;
  }
}

async function batchDelete() {
  if (selectedIds.value.length === 0 || !window.confirm(`确认删除选中的${selectedIds.value.length}个节点吗？`)) {
    return;
  }
  errorText.value = '';
  try {
    await store.removeNodes(selectedIds.value);
    selectedIds.value = [];
  } catch (error) {
    errorText.value = (error as Error).message;
  }
}

function toggleSelectAll(event: Event) {
  const target = event.target as HTMLInputElement;
  if (target.checked) {
    selectedIds.value = store.nodes.map((item) => item.id);
  } else {
    selectedIds.value = [];
  }
}

async function onImport(rows: ComputeNodePayload[]) {
  errorText.value = '';
  try {
    await store.importNodes(rows);
    importVisible.value = false;
  } catch (error) {
    errorText.value = (error as Error).message;
  }
}
</script>
