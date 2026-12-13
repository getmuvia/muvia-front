import { ImageOptimizerService } from './image-optimizer.service';

const { loadCompressor, compress } = vi.hoisted(() => ({
  loadCompressor: vi.fn(),
  compress: vi.fn(),
}));

vi.mock('browser-image-compression', () => {
  loadCompressor();
  return { default: compress };
});

describe('ImageOptimizerService', () => {
  it('loads the compressor on the first image and returns a WebP file', async () => {
    const optimizer = new ImageOptimizerService();
    const document = new File(['data'], 'model.glb', { type: 'model/gltf-binary' });

    expect(await optimizer.compressImage(document)).toBe(document);
    expect(loadCompressor).not.toHaveBeenCalled();

    const photo = new File(['original'], 'chair.photo.jpg', { type: 'image/jpeg' });
    compress.mockResolvedValueOnce(new Blob(['webp'], { type: 'image/webp' }));

    const result = await optimizer.compressImage(photo);

    expect(loadCompressor).toHaveBeenCalledOnce();
    expect(compress).toHaveBeenCalledWith(
      photo,
      expect.objectContaining({ useWebWorker: true, fileType: 'image/webp' }),
    );
    expect(result.name).toBe('chair.photo.webp');
    expect(result.type).toBe('image/webp');
  });

  it('returns the original image when compression fails', async () => {
    const error = new Error('Could not compress image');
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const photo = new File(['original'], 'chair.jpg', { type: 'image/jpeg' });
    compress.mockRejectedValueOnce(error);

    try {
      const optimizer = new ImageOptimizerService();
      expect(await optimizer.compressImage(photo)).toBe(photo);
      expect(log).toHaveBeenCalledWith('Image compression failed:', error);
    } finally {
      log.mockRestore();
    }
  });
});
