<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
    <div class="w-full max-w-2xl rounded-md bg-white shadow-lg">
      <div class="border-b px-6 py-4 text-base font-semibold">导入节点</div>
      <div class="space-y-4 p-6 text-sm">
        <div class="flex gap-2">
          <button class="rounded border px-3 py-2" @click="downloadTemplate">下载Excel模板</button>
          <input ref="fileInput" type="file" accept=".xlsx" class="hidden" @change="onFileChange" />
          <button class="rounded bg-blue-600 px-3 py-2 text-white" @click="fileInput?.click()">上传Excel文件</button>
        </div>
        <p v-if="uploadSummary" class="text-gray-700">{{ uploadSummary }}</p>
        <div v-if="errors.length > 0" class="max-h-48 overflow-auto rounded border border-red-200 bg-red-50 p-3 text-red-700">
          <p class="font-semibold">校验错误：</p>
          <ul class="list-disc pl-5">
            <li v-for="(item, index) in errors" :key="index">{{ item }}</li>
          </ul>
        </div>
      </div>
      <div class="flex justify-end gap-2 border-t px-6 py-4">
        <button class="rounded border px-4 py-2" @click="$emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import * as XLSX from 'xlsx';
import { ref } from 'vue';

import type { ComputeNodePayload, PoolOption } from '@/types/computeNode';
import { validateNode } from '@/utils/validation';

const props = defineProps<{
  visible: boolean;
  pools: PoolOption[];
}>();

const emit = defineEmits<{
  imported: [rows: ComputeNodePayload[]];
  close: [];
}>();

const fileInput = ref<HTMLInputElement | null>(null);
const errors = ref<string[]>([]);
const uploadSummary = ref('');

const headers = ['节点名称', '私网地址', '资源池编码', '设备形态', 'CPU厂商', '可信支持类型', '机密支持类型'];

function downloadTemplate() {
  const worksheet = XLSX.utils.aoa_to_sheet([
    headers,
    ['节点A', '10.0.0.1', 'POOL_BJ_A', 1, 1, '1,2', '31'],
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, '节点模板');
  XLSX.writeFile(workbook, '可信算力节点导入模板.xlsx');
}

function parseNumbers(value: unknown): number[] {
  if (typeof value === 'number') {
    return [value];
  }
  if (typeof value !== 'string') {
    return [];
  }
  return value
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((item) => Number.isFinite(item));
}

async function onFileChange(event: Event) {
  errors.value = [];
  uploadSummary.value = '';

  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) {
    return;
  }

  if (file.size > 5 * 1024 * 1024) {
    errors.value = ['文件大小不能超过5MB'];
    target.value = '';
    return;
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', dense: true });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<(string | number)[]>(firstSheet, { header: 1 });
  const payloadRows: ComputeNodePayload[] = [];

  rows.slice(1).forEach((row, index) => {
    if (!row || row.every((cell) => cell === undefined || `${cell}`.trim() === '')) {
      return;
    }

    const payload: ComputeNodePayload = {
      name: `${row[0] || ''}`.trim(),
      private_ip: `${row[1] || ''}`.trim(),
      pool_code: `${row[2] || ''}`.trim(),
      device_type: Number(row[3] || 0),
      cpu_vendor: Number(row[4] || 0),
      trusted_types: parseNumbers(row[5]),
      tee_types: parseNumbers(row[6]),
    };

    const result = validateNode(payload, props.pools);
    if (!result.success) {
      errors.value.push(`第${index + 2}行：${result.error.issues.map((item) => item.message).join('；')}`);
      return;
    }

    payloadRows.push(payload);
  });

  if (errors.value.length > 0) {
    uploadSummary.value = `校验失败，共${errors.value.length}条错误`;
    target.value = '';
    return;
  }

  emit('imported', payloadRows);
  uploadSummary.value = `校验通过，共${payloadRows.length}条记录`;
  target.value = '';
}
</script>
