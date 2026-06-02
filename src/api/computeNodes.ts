import { z } from 'zod';

import { endpoints } from '@/api/endpoints';
import { fallbackPoolList } from '@/api/fallbackData';
import http from '@/api/http';
import type { ComputeNode, ComputeNodeFilters, ComputeNodePayload, PoolOption } from '@/types/computeNode';

const poolsSchema = z.array(
  z.object({
    pool_code: z.string(),
    pool_name: z.string(),
  }),
);

const nodeSchema = z.object({
  id: z.number(),
  name: z.string(),
  private_ip: z.string(),
  pool_code: z.string(),
  pool_name: z.string().optional(),
  device_type: z.number(),
  cpu_vendor: z.number(),
  trusted_types: z.array(z.number()),
  tee_types: z.array(z.number()),
});

const nodesSchema = z.array(nodeSchema);

export async function getPools(): Promise<PoolOption[]> {
  try {
    const { data } = await http.get(endpoints.pools);
    return poolsSchema.parse(data);
  } catch {
    return fallbackPoolList;
  }
}

export async function getComputeNodes(filters: ComputeNodeFilters): Promise<ComputeNode[]> {
  const { data } = await http.get(endpoints.computeNodes, { params: filters });
  return nodesSchema.parse(data);
}

export async function createComputeNode(payload: ComputeNodePayload): Promise<ComputeNode> {
  const { data } = await http.post(endpoints.computeNodes, payload);
  return nodeSchema.parse(data);
}

export async function updateComputeNode(id: number, payload: ComputeNodePayload): Promise<ComputeNode> {
  const { data } = await http.put(`${endpoints.computeNodes}/${id}`, payload);
  return nodeSchema.parse(data);
}

export async function deleteComputeNode(id: number): Promise<void> {
  await http.delete(`${endpoints.computeNodes}/${id}`);
}

export async function batchDeleteComputeNodes(ids: number[]): Promise<void> {
  await http.post(endpoints.computeNodesBatchDelete, { ids });
}

export async function importComputeNodes(rows: ComputeNodePayload[]): Promise<void> {
  try {
    await http.post(endpoints.computeNodesImport, rows);
  } catch {
    for (const row of rows) {
      await createComputeNode(row);
    }
  }
}
