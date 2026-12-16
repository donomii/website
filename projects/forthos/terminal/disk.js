// The exclusive Web Lock covers initial installation as well as normal use.
async function existing(directory, name) {
  try {
    return await directory.getFileHandle(name);
  } catch (error) {
    if (error.name === "NotFoundError") return null;
    throw error;
  }
}

export async function loadAsset(name) {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw new Error(name + " returned HTTP " + response.status);
  return response;
}

async function seedVolume(file, geometry) {
  const compressed = await loadAsset("root.img.gz");
  const stream = compressed.body.pipeThrough(new DecompressionStream("gzip"));
  const bytes = await new Response(stream).arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = [...digest].map(byte => byte.toString(16).padStart(2, "0")).join("");
  if (bytes.byteLength !== geometry.bytes || hex !== geometry.sha256) {
    throw new Error("The packaged root disk failed its size or checksum check.");
  }
  // close publishes the complete seed atomically. An interrupted first install
  // leaves an empty file and its installation marker, so the next boot retries.
  const writer = await file.createWritable();
  try {
    await writer.write(bytes);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

export async function openDisk() {
  const geometry = await (await loadAsset("disk.json")).json();
  if (!Number.isSafeInteger(geometry.bytes) || geometry.bytes <= 0 ||
      geometry.bytes % 512 !== 0 || geometry.bytes / 512 > 0xffffffff) {
    throw new Error("Invalid root disk geometry.");
  }
  const root = await navigator.storage.getDirectory();
  const directory = await root.getDirectoryHandle("forthos", { create: true });
  let marker = await existing(directory, "installing");
  let file = await existing(directory, "root.ext4");
  const versionFile = await existing(directory, "seed.sha256");
  const currentSha = versionFile ? await (await versionFile.getFile()).text() : "";
  if (!file || currentSha !== geometry.sha256) {
    marker = await directory.getFileHandle("installing", { create: true });
    file = await directory.getFileHandle("root.ext4", { create: true });
    await seedVolume(file, geometry);
    const vf = await directory.getFileHandle("seed.sha256", { create: true });
    const vw = await vf.createWritable();
    await vw.write(geometry.sha256);
    await vw.close();
  } else if (marker && (await file.getFile()).size === 0) {
    await seedVolume(file, geometry);
  }
  const disk = await file.createSyncAccessHandle();
  try {
    if (disk.getSize() !== geometry.bytes) throw new Error("Stored root disk has an unexpected size.");
    if (marker) await directory.removeEntry("installing");
    return disk;
  } catch (error) {
    disk.close();
    throw error;
  }
}

