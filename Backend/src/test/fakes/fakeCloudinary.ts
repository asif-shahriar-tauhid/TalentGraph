import { Writable } from "node:stream";
import { cloudinary } from "../../app/lib/cloudinary";
import {
  executeFaultSpec,
  installScopedFetchStub,
  type FaultSpec,
} from "./httpFake";

export interface FakeCloudinaryAsset {
  publicId: string;
  secureUrl: string;
  resourceType: string;
  bytes: Buffer;
}

/**
 * Fault-injecting fake for Cloudinary uploads/deletes/pings and `res.cloudinary.com` downloads.
 */
export class FakeCloudinary {
  readonly assets = new Map<string, FakeCloudinaryAsset>();
  readonly deletedPublicIds: string[] = [];
  private readonly faultQueue: FaultSpec[] = [];
  private uploadCounter = 0;

  enqueueFault(spec: FaultSpec): void {
    this.faultQueue.push(spec);
  }

  setAsset(publicId: string, bytes: Buffer, resourceType = "raw"): string {
    const secureUrl = `https://res.cloudinary.com/testcloud/${resourceType}/upload/v1/${publicId}`;
    this.assets.set(publicId, { publicId, secureUrl, resourceType, bytes });
    return secureUrl;
  }

  reset(): void {
    this.assets.clear();
    this.deletedPublicIds.length = 0;
    this.faultQueue.length = 0;
    this.uploadCounter = 0;
  }

  install(): { restore: () => void } {
    const origUploadStream = cloudinary.uploader.upload_stream;
    const origDestroy = cloudinary.uploader.destroy;
    const origPing = cloudinary.api.ping;

    const consumeSdkFault = async (): Promise<Response | null> => {
      const next = this.faultQueue.shift();
      if (!next) return null;
      return executeFaultSpec(next);
    };

    cloudinary.uploader.upload_stream = ((
      optionsOrCb: Record<string, unknown> | ((err: unknown, res?: unknown) => void),
      maybeCb?: (err: unknown, res?: unknown) => void,
    ) => {
      const cb = typeof optionsOrCb === "function" ? optionsOrCb : maybeCb!;
      const opts = typeof optionsOrCb === "function" ? {} : optionsOrCb;
      const chunks: Buffer[] = [];
      const self = this;

      const writable = new Writable({
        write(chunk, _encoding, done) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          done();
        },
        final(done) {
          void (async () => {
            try {
              const faultResp = await consumeSdkFault();
              if (faultResp) {
                if (faultResp.status >= 400) {
                  const err = Object.assign(new Error(`Cloudinary HTTP ${faultResp.status}`), {
                    http_code: faultResp.status,
                  });
                  cb(err);
                  done();
                  return;
                }
                const text = await faultResp.text();
                try {
                  const parsed = JSON.parse(text);
                  cb(null, parsed);
                } catch {
                  cb(new SyntaxError(`Malformed Cloudinary JSON body: ${text}`));
                }
                done();
                return;
              }

              self.uploadCounter += 1;
              const folder = typeof opts.folder === "string" ? opts.folder : "uploads";
              const resourceType =
                typeof opts.resource_type === "string" && opts.resource_type !== "auto"
                  ? opts.resource_type
                  : "raw";
              const publicId =
                typeof opts.public_id === "string" && opts.public_id.length > 0
                  ? `${folder}/${opts.public_id}`
                  : `${folder}/fake_${self.uploadCounter}`;
              const bytes = Buffer.concat(chunks);
              const secureUrl = `https://res.cloudinary.com/testcloud/${resourceType}/upload/v1/${publicId}`;

              self.assets.set(publicId, { publicId, secureUrl, resourceType, bytes });
              cb(null, {
                public_id: publicId,
                secure_url: secureUrl,
                url: secureUrl,
                resource_type: resourceType,
                bytes: bytes.length,
              });
              done();
            } catch (err) {
              cb(err);
              done();
            }
          })();
        },
      });

      return writable as unknown as ReturnType<typeof origUploadStream>;
    }) as typeof origUploadStream;

    cloudinary.uploader.destroy = (async (publicId: string) => {
      const faultResp = await consumeSdkFault();
      if (faultResp) {
        if (faultResp.status >= 400) {
          throw Object.assign(new Error(`Cloudinary destroy HTTP ${faultResp.status}`), {
            http_code: faultResp.status,
          });
        }
        return faultResp.json();
      }
      this.deletedPublicIds.push(publicId);
      this.assets.delete(publicId);
      return { result: "ok" };
    }) as typeof origDestroy;

    cloudinary.api.ping = (async () => {
      const faultResp = await consumeSdkFault();
      if (faultResp) {
        if (faultResp.status >= 400) {
          throw Object.assign(new Error(`Cloudinary ping HTTP ${faultResp.status}`), {
            http_code: faultResp.status,
          });
        }
        return faultResp.json();
      }
      return { status: "ok" };
    }) as typeof origPing;

    const fetchStub = installScopedFetchStub(async (url, init) => {
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return null;
      }
      if (parsed.hostname.toLowerCase() !== "res.cloudinary.com" && parsed.hostname.toLowerCase() !== "api.cloudinary.com") {
        return null;
      }

      const queued = this.faultQueue.shift();
      if (queued) {
        return executeFaultSpec(queued, init?.signal);
      }

      const decodedUrl = decodeURIComponent(url);
      for (const asset of this.assets.values()) {
        if (url.includes(asset.publicId) || decodedUrl.includes(asset.publicId)) {
          return executeFaultSpec(
            {
              mode: "ok",
              status: 200,
              body: asset.bytes,
              headers: { "Content-Type": "application/pdf" },
            },
            init?.signal,
          );
        }
      }

      return executeFaultSpec({ mode: "httpError", status: 404, body: "Not found" }, init?.signal);
    });

    return {
      restore: () => {
        cloudinary.uploader.upload_stream = origUploadStream;
        cloudinary.uploader.destroy = origDestroy;
        cloudinary.api.ping = origPing;
        fetchStub.restore();
      },
    };
  }
}
