import { NextFunction, Request, RequestHandler, Response } from 'express';
import { routeLabel } from '../../common/observability/logger.config';
import { MetricsService } from './metrics.service';

/**
 * Counts and times every HTTP request. The route label is the template (/tickets/:id),
 * never the concrete URL, so label cardinality stays bounded.
 */
export function httpMetricsMiddleware(metrics: MetricsService): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    const started = process.hrtime.bigint();
    let recorded = false;
    metrics.httpInProgress.inc();

    const record = () => {
      if (recorded) return;
      recorded = true;
      const seconds = Number(process.hrtime.bigint() - started) / 1e9;
      const labels = { method: req.method, route: routeLabel(req), status: String(res.statusCode) };
      metrics.httpRequests.inc(labels);
      metrics.httpDuration.observe(labels, seconds);
      metrics.httpInProgress.dec();
    };
    // 'close' covers clients that disconnect before the response is finished.
    res.once('finish', record);
    res.once('close', record);
    next();
  };
}
