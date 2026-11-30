#!/usr/bin/env python3
"""Upload a folder to the R2 bucket, skipping files that are already there with the same size.
Usage: upload_r2.py <folder> [prefix]. Uses short-lived keys from the Cloudflare API (token injected by the proxy)."""
import json, mimetypes, os, sys, time, urllib.request
import boto3
from boto3.s3.transfer import TransferConfig
from concurrent.futures import ThreadPoolExecutor

ACCOUNT = "e8d49e178a63edfd5ab1dda248a78735"
BUCKET = "dda-records"
PARENT = "7c01ff9a5b6b11274a2530dca834a5a3"
mimetypes.add_type("audio/flac", ".flac"); mimetypes.add_type("audio/ogg", ".opus"); mimetypes.add_type("application/atom+xml", ".atom")
mimetypes.add_type("application/rss+xml", ".rss"); mimetypes.add_type("image/svg+xml", ".svg")

def creds():
    req = urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/r2/temp-access-credentials",
        data=json.dumps({"bucket": BUCKET, "parentAccessKeyId": PARENT, "permission": "object-read-write", "ttlSeconds": 3600*6}).encode(),
        headers={"Authorization": "Bearer proxy-injected", "Content-Type": "application/json"}, method="POST")
    return json.load(urllib.request.urlopen(req, timeout=60))["result"]

def client():
    c = creds()
    return boto3.client("s3", endpoint_url=f"https://{ACCOUNT}.r2.cloudflarestorage.com", region_name="auto",
        aws_access_key_id=c["accessKeyId"], aws_secret_access_key=c["secretAccessKey"], aws_session_token=c["sessionToken"])

def main():
    root = sys.argv[1]; prefix = sys.argv[2] if len(sys.argv) > 2 else ""
    s3 = client()
    existing = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=BUCKET, Prefix=prefix):
        for o in page.get("Contents", []): existing[o["Key"]] = o["Size"]
    files = []
    for d, _, fs in os.walk(root):
        for f in fs:
            p = os.path.join(d, f); key = prefix + os.path.relpath(p, root).replace(os.sep, "/")
            if existing.get(key) != os.path.getsize(p): files.append((p, key))
    total = sum(os.path.getsize(p) for p, _ in files)
    print(f"{len(files)} files to upload ({total/1e9:.2f} GB); {len(existing)} already there", flush=True)
    cfg = TransferConfig(multipart_threshold=64*1024*1024, multipart_chunksize=64*1024*1024, max_concurrency=4)
    done = [0]
    def up(item):
        p, key = item
        ct = mimetypes.guess_type(p)[0] or "application/octet-stream"
        if key.endswith(".html"): ct = "text/html; charset=utf-8"
        for attempt in range(4):
            try:
                s3.upload_file(p, BUCKET, key, ExtraArgs={"ContentType": ct}, Config=cfg); break
            except Exception as e:
                if attempt == 3: print("FAILED", key, e, flush=True)
                time.sleep(5 * (attempt + 1))
        done[0] += os.path.getsize(p)
        return key
    with ThreadPoolExecutor(6) as ex:
        for i, _ in enumerate(ex.map(up, files), 1):
            if i % 200 == 0: print(f"{i}/{len(files)} files, {done[0]/1e9:.2f} GB", flush=True)
    print("upload done", flush=True)

if __name__ == "__main__":
    main()
