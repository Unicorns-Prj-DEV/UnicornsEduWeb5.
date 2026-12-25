import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

/**
 * Kiểm kê route HTTP từ metadata thật của controller (không boot Nest, không
 * DB). Dùng chung cho spec ma trận RBAC (`src/auth/rbac-role-union.spec.ts`)
 * và e2e RBAC (`test/rbac/*.e2e-spec.ts`).
 */

export type ControllerClass = { name: string; prototype: object };

export interface RouteRef {
  controller: ControllerClass;
  methodName: string;
  handler: object;
  /** `GET`, `POST`, … */
  httpMethod: string;
  /** Đường dẫn ghép controller + handler, vd `/class/:id/students`. */
  path: string;
  /** `ClassController.getClassById` — khoá ổn định cho báo cáo. */
  key: string;
}

const SRC_ROOT = path.join(__dirname, '..', '..', 'src');

function walkControllerFiles(dir: string, files: string[]) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkControllerFiles(full, files);
    else if (entry.name.endsWith('.controller.ts')) files.push(full);
  }
}

/** Mọi class có `@Controller()` trong `src/**\/*.controller.ts`. */
export function loadAllControllers(srcRoot = SRC_ROOT): ControllerClass[] {
  const files: string[] = [];
  walkControllerFiles(srcRoot, files);

  const controllers = new Set<ControllerClass>();
  for (const file of files.sort()) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(file) as Record<string, unknown>;
    for (const value of Object.values(mod)) {
      if (
        typeof value === 'function' &&
        Reflect.getMetadata(PATH_METADATA, value) !== undefined
      ) {
        controllers.add(value as unknown as ControllerClass);
      }
    }
  }
  return [...controllers].sort((a, b) => a.name.localeCompare(b.name));
}

function firstPath(value: unknown): string {
  if (Array.isArray(value)) return firstPath(value[0]);
  return typeof value === 'string' ? value : '';
}

function joinRoutePath(...parts: string[]): string {
  const joined = parts
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  return `/${joined}`;
}

export function listRoutes(controllers: ControllerClass[]): RouteRef[] {
  const routes: RouteRef[] = [];
  for (const controller of controllers) {
    const controllerPath = firstPath(
      Reflect.getMetadata(PATH_METADATA, controller),
    );
    for (const methodName of Object.getOwnPropertyNames(controller.prototype)) {
      if (methodName === 'constructor') continue;
      const handler = (controller.prototype as Record<string, unknown>)[
        methodName
      ];
      if (typeof handler !== 'function') continue;
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as
        | RequestMethod
        | undefined;
      if (method === undefined) continue;
      routes.push({
        controller,
        methodName,
        handler,
        httpMethod: RequestMethod[method],
        path: joinRoutePath(
          controllerPath,
          firstPath(Reflect.getMetadata(PATH_METADATA, handler)),
        ),
        key: `${controller.name}.${methodName}`,
      });
    }
  }
  return routes;
}
