import type { IncomingMessage, ServerResponse } from "node:http";
import type { PulseScopeClient } from "./client.js";

export type NextRouteHandler<TReq extends Request = Request, TContext = unknown> = (
  request: TReq,
  context: TContext
) => Promise<Response> | Response;

export interface TrackingOptions {
  routePattern?: string;
}

/**
 * Non-blocking wrapper for Next.js App Router route handlers.
 * Measures wall-clock latency with performance.now() and records without blocking the HTTP response.
 */
export function withNextRouteTracking<TReq extends Request = Request, TContext = unknown>(
  client: PulseScopeClient,
  handler: NextRouteHandler<TReq, TContext>,
  options?: TrackingOptions
): NextRouteHandler<TReq, TContext> {
  return async (request: TReq, context: TContext): Promise<Response> => {
    const start = performance.now();
    try {
      const response = await handler(request, context);
      const latencyMs = performance.now() - start;
      client.record({
        method: request.method,
        path: options?.routePattern ?? request.url,
        statusCode: response.status,
        latencyMs,
      });
      return response;
    } catch (err) {
      const latencyMs = performance.now() - start;
      client.record({
        method: request.method,
        path: options?.routePattern ?? request.url,
        statusCode: 500,
        latencyMs,
      });
      throw err;
    }
  };
}

/**
 * Non-blocking Express/Connect/Node HTTP middleware using response 'finish' event.
 */
export function createNodeMiddleware(
  client: PulseScopeClient,
  options?: TrackingOptions
): (req: IncomingMessage, res: ServerResponse, next: () => void) => void {
  return (req, res, next) => {
    const start = performance.now();
    res.once("finish", () => {
      const latencyMs = performance.now() - start;
      client.record({
        method: req.method ?? "GET",
        path: options?.routePattern ?? req.url ?? "/",
        statusCode: res.statusCode || 200,
        latencyMs,
      });
    });
    next();
  };
}
