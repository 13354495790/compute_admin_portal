import { z } from 'zod';

import type { ComputeNodePayload, PoolOption } from '@/types/computeNode';
import { cpuVendorAllowedTeeTypes } from '@/types/computeNode';

const ipv4Regex = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

export function isValidIpv4(ip: string): boolean {
  return ipv4Regex.test(ip);
}

export function validateCpuTeeCombination(cpuVendor: number, teeTypes: number[]): string[] {
  const allowed = cpuVendorAllowedTeeTypes[cpuVendor] || [];
  const invalid = teeTypes.filter((item) => !allowed.includes(item));
  if (invalid.length > 0) {
    return ['当前CPU厂商不支持所选机密类型'];
  }
  return [];
}

export function createNodeSchema(poolList: PoolOption[]) {
  const poolCodes = new Set(poolList.map((pool) => pool.pool_code));
  return z
    .object({
      name: z.string().trim().min(1, '节点名称不能为空'),
      private_ip: z.string().trim().min(1, '私网地址不能为空').refine((value) => isValidIpv4(value), '私网地址格式错误'),
      pool_code: z.string().trim().min(1, '请选择资源池').refine((value) => poolCodes.has(value), '资源池编码无效'),
      device_type: z.number().min(1, '请选择设备形态'),
      cpu_vendor: z.number().min(1, '请选择CPU厂商'),
      trusted_types: z.array(z.number()).min(1, '至少选择一个可信支持类型'),
      tee_types: z.array(z.number()).min(1, '至少选择一个机密支持类型'),
    })
    .superRefine((data, ctx) => {
      for (const message of validateCpuTeeCombination(data.cpu_vendor, data.tee_types)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tee_types'],
          message,
        });
      }
    });
}

export function validateNode(payload: ComputeNodePayload, poolList: PoolOption[]) {
  return createNodeSchema(poolList).safeParse(payload);
}
