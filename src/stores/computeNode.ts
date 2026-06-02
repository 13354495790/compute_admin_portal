import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import {
  batchDeleteComputeNodes,
  createComputeNode,
  deleteComputeNode,
  getComputeNodes,
  getPools,
  importComputeNodes,
  updateComputeNode,
} from '@/api/computeNodes';
import type { ComputeNode, ComputeNodeFilters, ComputeNodePayload, PoolOption } from '@/types/computeNode';

export const useComputeNodeStore = defineStore('computeNode', () => {
  const loading = ref(false);
  const pools = ref<PoolOption[]>([]);
  const nodes = ref<ComputeNode[]>([]);
  const filters = ref<ComputeNodeFilters>({});

  const poolMap = computed(() => {
    const result = new Map<string, string>();
    pools.value.forEach((pool) => result.set(pool.pool_code, pool.pool_name));
    return result;
  });

  async function loadPools() {
    pools.value = await getPools();
  }

  async function loadNodes() {
    loading.value = true;
    try {
      nodes.value = await getComputeNodes(filters.value);
    } finally {
      loading.value = false;
    }
  }

  async function saveNode(payload: ComputeNodePayload, id?: number) {
    if (id) {
      await updateComputeNode(id, payload);
    } else {
      await createComputeNode(payload);
    }
    await loadNodes();
  }

  async function removeNode(id: number) {
    await deleteComputeNode(id);
    await loadNodes();
  }

  async function removeNodes(ids: number[]) {
    if (ids.length === 0) {
      return;
    }
    await batchDeleteComputeNodes(ids);
    await loadNodes();
  }

  async function importNodes(rows: ComputeNodePayload[]) {
    await importComputeNodes(rows);
    await loadNodes();
  }

  return {
    loading,
    pools,
    nodes,
    filters,
    poolMap,
    loadPools,
    loadNodes,
    saveNode,
    removeNode,
    removeNodes,
    importNodes,
  };
});
