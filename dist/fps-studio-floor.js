// Shared dimensions of the studio floor finishes (world units).
export const studioFloor = Object.freeze({stageRadius: 7.1, galleryEdge: 8, greenRoomEdge: 14.75});

export function studioSurfaceAt(x, z, jumpPads = []) {
 if (Math.abs(z) >= studioFloor.greenRoomEdge) return 'carpet';
 if (x >= studioFloor.galleryEdge) return 'carpet';
 if (x <= -studioFloor.galleryEdge) return 'metal';
 if (jumpPads.some(pad => Math.hypot(x - pad.x, z - pad.z) <= pad.r)) return 'metal';
 return Math.hypot(x, z) <= studioFloor.stageRadius ? 'wood' : 'concrete';
}
