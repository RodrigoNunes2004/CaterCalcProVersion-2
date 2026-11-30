import type { Request, Response, NextFunction } from "express";

/** Hide maintenance and diagnostic routes outside local development. */
export function notFoundInProduction(_req: Request, res: Response, next: NextFunction) {
  if (process.env.NODE_ENV === "production") {
    res.status(404).json({ error: "Not found" });
    return;
  }
  next();
}
