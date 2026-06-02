<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
    <div class="w-full max-w-2xl rounded-md bg-white shadow-lg">
      <div class="border-b px-6 py-4 text-base font-semibold">{{ isEdit ? '编辑节点' : '新增节点' }}</div>
      <form class="grid grid-cols-2 gap-4 p-6" @submit.prevent="onSubmit">
        <label class="text-sm">
          节点名称
          <input v-model.trim="form.name" class="mt-1 w-full rounded border px-3 py-2" />
        </label>
        <label class="text-sm">
          私网地址
          <input v-model.trim="form.private_ip" class="mt-1 w-full rounded border px-3 py-2" placeholder="例如 10.10.10.10" />
        </label>
        <label class="text-sm">
          所属资源池
          <select v-model="form.pool_code" class="mt-1 w-full rounded border px-3 py-2">
            <option value="">请选择</option>
            <option v-for="pool in pools" :key="pool.pool_code" :value="pool.pool_code">{{ pool.pool_name }}</option>
          </select>
        </label>
        <label class="text-sm">
          设备形态
          <select v-model.number="form.device_type" class="mt-1 w-full rounded border px-3 py-2">
            <option :value="0">请选择</option>
            <option v-for="(label, value) in deviceTypeLabels" :key="value" :value="Number(value)">{{ label }}</option>
          </select>
        </label>
        <label class="text-sm">
          CPU厂商
          <select v-model.number="form.cpu_vendor" class="mt-1 w-full rounded border px-3 py-2" @change="onCpuVendorChange">
            <option :value="0">请选择</option>
            <option v-for="(label, value) in cpuVendorLabels" :key="value" :value="Number(value)">{{ label }}</option>
          </select>
        </label>
        <div class="text-sm">
          可信支持类型
          <div class="mt-1 flex flex-wrap gap-2 rounded border p-2">
            <label v-for="(label, value) in trustedTypeLabels" :key="value" class="flex items-center gap-1">
              <input v-model="form.trusted_types" type="checkbox" :value="Number(value)" />
              {{ label }}
            </label>
          </div>
        </div>
        <div class="col-span-2 text-sm">
          机密支持类型
          <div class="mt-1 flex flex-wrap gap-2 rounded border p-2">
            <label v-for="(label, value) in teeTypeLabels" :key="value" class="flex items-center gap-1 text-sm">
              <input
                v-model="form.tee_types"
                type="checkbox"
                :value="Number(value)"
                :disabled="isTeeDisabled(Number(value))"
              />
              <span :class="isTeeDisabled(Number(value)) ? 'text-gray-400' : ''">{{ label }}</span>
            </label>
          </div>
        </div>

        <p v-if="errorText" class="col-span-2 text-sm text-red-600">{{ errorText }}</p>

        <div class="col-span-2 flex justify-end gap-2">
          <button type="button" class="rounded border px-4 py-2" @click="$emit('close')">取消</button>
          <button type="submit" class="rounded bg-blue-600 px-4 py-2 text-white">保存</button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';

import type { ComputeNode, ComputeNodePayload, PoolOption } from '@/types/computeNode';
import {
  cpuVendorAllowedTeeTypes,
  cpuVendorLabels,
  deviceTypeLabels,
  teeTypeLabels,
  trustedTypeLabels,
} from '@/types/computeNode';
import { validateNode } from '@/utils/validation';

const props = defineProps<{
  visible: boolean;
  pools: PoolOption[];
  initial?: ComputeNode;
}>();

const emit = defineEmits<{
  close: [];
  save: [payload: ComputeNodePayload, id?: number];
}>();

const defaultForm = (): ComputeNodePayload => ({
  name: '',
  private_ip: '',
  pool_code: '',
  device_type: 0,
  cpu_vendor: 0,
  trusted_types: [],
  tee_types: [],
});

const form = reactive<ComputeNodePayload>(defaultForm());
const errorText = ref('');
const isEdit = ref(false);

watch(
  () => props.visible,
  (show) => {
    if (!show) {
      return;
    }
    errorText.value = '';
    const source = props.initial;
    if (source) {
      Object.assign(form, {
        name: source.name,
        private_ip: source.private_ip,
        pool_code: source.pool_code,
        device_type: source.device_type,
        cpu_vendor: source.cpu_vendor,
        trusted_types: [...source.trusted_types],
        tee_types: [...source.tee_types],
      });
      isEdit.value = true;
    } else {
      Object.assign(form, defaultForm());
      isEdit.value = false;
    }
  },
  { immediate: true },
);

function onCpuVendorChange() {
  const allowed = cpuVendorAllowedTeeTypes[form.cpu_vendor] || [];
  form.tee_types = form.tee_types.filter((item) => allowed.includes(item));
}

function isTeeDisabled(value: number) {
  if (!form.cpu_vendor) {
    return false;
  }
  return !(cpuVendorAllowedTeeTypes[form.cpu_vendor] || []).includes(value);
}

function onSubmit() {
  const result = validateNode(form, props.pools);
  if (!result.success) {
    errorText.value = result.error.issues.map((item) => item.message).join('；');
    return;
  }
  emit('save', { ...form }, props.initial?.id);
}
</script>
