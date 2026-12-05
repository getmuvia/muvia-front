import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';

import { CreateProductAsset } from '@core/models/product/create-product.dto';
import { ImageOptimizerService } from '@core/services/image-optimizer/image-optimizer.service';
import { LoggerService } from '@core/services/logger/logger';
import { UploadFileService, UploadResponse } from '@core/services/uploadFile/upload-file';
import {
    DraftFileUploadError,
    DraftSubmissionCancelledError,
    ProductDraftAssets,
    ProductDraftFiles,
} from './product-draft-files';

describe('ProductDraftFiles', () => {
    let draft: ProductDraftFiles;
    let uploadFile: ReturnType<typeof vi.fn>;
    let deleteFile: ReturnType<typeof vi.fn>;
    let compressImage: ReturnType<typeof vi.fn>;
    let createObjectURL: Mock<typeof URL.createObjectURL>;
    let revokeObjectURL: Mock<typeof URL.revokeObjectURL>;
    let logger: { error: ReturnType<typeof vi.fn>; warn: ReturnType<typeof vi.fn> };
    const uploaded: UploadResponse = { key: 'products/seller/image.webp', url: 'https://storage.example/image.webp' };
    const localFile = new File(['image'], 'image.webp', { type: 'image/webp' });

    beforeEach(() => {
        uploadFile = vi.fn().mockReturnValue(of(uploaded));
        deleteFile = vi.fn().mockReturnValue(of(undefined));
        compressImage = vi.fn((file: File) => Promise.resolve(file));
        logger = { error: vi.fn(), warn: vi.fn() };
        let nextUrl = 0;
        createObjectURL = vi.fn<typeof URL.createObjectURL>(() => `blob:preview-${++nextUrl}`);
        revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
        vi.stubGlobal('URL', class extends URL {
            static override createObjectURL = createObjectURL;
            static override revokeObjectURL = revokeObjectURL;
        });
        TestBed.configureTestingModule({
            providers: [
                ProductDraftFiles,
                { provide: UploadFileService, useValue: { uploadFile, deleteFile } },
                { provide: ImageOptimizerService, useValue: { compressImage } },
                { provide: LoggerService, useValue: logger },
            ],
        });
        draft = TestBed.inject(ProductDraftFiles);
    });

    afterEach(() => {
        TestBed.resetTestingModule();
        vi.unstubAllGlobals();
    });

    it('preserves existing remote assets without uploading or deleting them', async () => {
        const assets = images('https://storage.example/existing.webp');
        const persist = vi.fn().mockResolvedValue('saved');

        await expect(draft.save(assets, persist)).resolves.toBe('saved');
        draft.reset();

        expect(persist).toHaveBeenCalledWith(assets);
        expect(uploadFile).not.toHaveBeenCalled();
        expect(deleteFile).not.toHaveBeenCalled();
        expect(createObjectURL).not.toHaveBeenCalled();
        expect(revokeObjectURL).not.toHaveBeenCalled();
    });

    it('keeps a preview alive while retained and revokes each preview once', () => {
        const first = draft.createPreview(localFile, 'image');
        const second = draft.createPreview(localFile, 'image');
        expect(createObjectURL).toHaveBeenNthCalledWith(1, localFile);
        expect(createObjectURL).toHaveBeenNthCalledWith(2, localFile);
        expect(first).not.toBe(second);
        expect(revokeObjectURL).not.toHaveBeenCalled();

        draft.retain(new Set([second]));
        draft.retain(new Set([second]));
        expect(revokeObjectURL.mock.calls).toEqual([[first]]);
        expect(draft.pendingCount()).toBe(1);

        draft.reset();
        expect(revokeObjectURL.mock.calls).toEqual([[first], [second]]);
    });

    it('resolves images and both model formats using their upload purposes', async () => {
        const glb = new File(['glb'], 'model.glb', { type: 'model/gltf-binary' });
        const usdz = new File(['usdz'], 'model.usdz', { type: 'model/vnd.usdz+zip' });
        const assets: ProductDraftAssets = {
            images: images(draft.createPreview(localFile, 'image')).images,
            glb: model(draft.createPreview(glb, 'model_3d'), 'glb'),
            usdz: model(draft.createPreview(usdz, 'model_3d'), 'usdz'),
        };
        uploadFile.mockImplementation((file: File) => of({ key: file.name, url: `https://storage.example/${file.name}` }));
        const persist = vi.fn().mockResolvedValue(undefined);

        await draft.save(assets, persist);
        draft.reset();

        expect(uploadFile.mock.calls.map(call => [call[0], call[1], call[2]])).toEqual([
            [localFile, 'product_image', 'local'],
            [glb, 'product_model', 'local'],
            [usdz, 'product_model', 'local'],
        ]);
        expect(persist).toHaveBeenCalledWith({
            images: [{ ...assets.images[0], url: 'https://storage.example/image.webp' }],
            glb: { ...assets.glb, url: 'https://storage.example/model.glb' },
            usdz: { ...assets.usdz, url: 'https://storage.example/model.usdz' },
        });
        expect(draft.pendingCount()).toBe(0);
        expect(revokeObjectURL.mock.calls).toEqual([
            [assets.images[0].url],
            [assets.glb?.url],
            [assets.usdz?.url],
        ]);
        expect(deleteFile).not.toHaveBeenCalled();
    });

    it('uploads two files at a time and persists images in gallery order', async () => {
        const first = new Subject<UploadResponse>();
        const second = new Subject<UploadResponse>();
        const third = new Subject<UploadResponse>();
        const assets = images(...['first', 'second', 'third'].map(name =>
            draft.createPreview(new File(['image'], name + '.webp', { type: 'image/webp' }), 'image'),
        ));
        uploadFile.mockReturnValueOnce(first).mockReturnValueOnce(second).mockReturnValueOnce(third);
        const persist = vi.fn().mockResolvedValue(undefined);
        const save = draft.save(assets, persist);

        await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
        second.next({ key: 'second', url: 'https://storage.example/second.webp' });
        await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(3));
        third.next({ key: 'third', url: 'https://storage.example/third.webp' });
        expect(persist).not.toHaveBeenCalled();
        first.next({ key: 'first', url: 'https://storage.example/first.webp' });
        await save;

        expect(persist).toHaveBeenCalledWith({
            images: assets.images.map((asset, index) => ({
                ...asset, url: 'https://storage.example/' + ['first', 'second', 'third'][index] + '.webp',
            })),
            glb: null,
            usdz: null,
        });
    });

    it('waits for active uploads before rolling back a partial failure and allows retry', async () => {
        const failure = new Error('Storage unavailable');
        const second = new File(['image'], 'second.webp', { type: 'image/webp' });
        const third = new File(['image'], 'third.webp', { type: 'image/webp' });
        const assets = images(...[localFile, second, third].map(file => draft.createPreview(file, 'image')));
        const pending = new Subject<UploadResponse>();
        const broken = new Subject<UploadResponse>();
        uploadFile.mockReturnValueOnce(pending).mockReturnValueOnce(broken);
        const persist = vi.fn().mockResolvedValue(undefined);

        const save = expect(draft.save(assets, persist)).rejects.toMatchObject({
            fileName: 'second.webp', cause: failure,
        });
        await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(2));
        broken.error(failure);
        await Promise.resolve();
        expect(deleteFile).not.toHaveBeenCalled();
        pending.next(uploaded);
        await save;

        expect(uploadFile).toHaveBeenCalledTimes(2);
        expect(persist).not.toHaveBeenCalled();
        expect(deleteFile).toHaveBeenCalledExactlyOnceWith(uploaded.key);
        expect(draft.pendingCount()).toBe(3);
        expect(revokeObjectURL).not.toHaveBeenCalled();
        await draft.save(assets, persist);
        expect(uploadFile).toHaveBeenCalledTimes(5);
        expect(draft.pendingCount()).toBe(0);
    });

    it('uses the original image if compression fails', async () => {
        compressImage.mockRejectedValue(new Error('Worker failed'));
        const url = draft.createPreview(localFile, 'image');

        await draft.save(images(url), vi.fn().mockResolvedValue(undefined));

        expect(uploadFile).toHaveBeenCalledWith(localFile, 'product_image', 'local');
        expect(logger.warn).toHaveBeenCalledOnce();
    });

    it('invalidates pending compression on reset without uploading files from the old product', async () => {
        const compression = deferred<File>();
        compressImage.mockReturnValue(compression.promise);
        const oldUrl = draft.createPreview(localFile, 'image');
        const persist = vi.fn();
        const submission = draft.save(images(oldUrl), persist);
        const cancelled = expect(submission).rejects.toBeInstanceOf(DraftSubmissionCancelledError);

        draft.reset();
        compressImage.mockResolvedValue(localFile);
        const newUrl = draft.createPreview(localFile, 'image');
        compression.resolve(localFile);
        await cancelled;

        expect(uploadFile).not.toHaveBeenCalled();
        expect(persist).not.toHaveBeenCalled();
        expect(draft.pendingCount()).toBe(1);
        expect(revokeObjectURL).toHaveBeenCalledWith(oldUrl);
        expect(revokeObjectURL).not.toHaveBeenCalledWith(newUrl);
    });

    it('cleans a late upload after reset without changing the new product session', async () => {
        const upload = new Subject<UploadResponse>();
        uploadFile.mockReturnValue(upload);
        const oldUrl = draft.createPreview(localFile, 'image');
        const persist = vi.fn();
        const submission = draft.save(images(oldUrl), persist);
        const cancelled = expect(submission).rejects.toBeInstanceOf(DraftSubmissionCancelledError);
        await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledOnce());

        draft.reset();
        draft.createPreview(localFile, 'image');
        upload.next(uploaded);
        upload.complete();
        await cancelled;

        expect(deleteFile).toHaveBeenCalledOnce();
        expect(deleteFile).toHaveBeenCalledWith(uploaded.key);
        expect(persist).not.toHaveBeenCalled();
        expect(draft.pendingCount()).toBe(1);
    });

    it('waits for persistence before cleaning uploads from a discarded session', async () => {
        const persistence = deferred<void>();
        const oldUrl = draft.createPreview(localFile, 'image');
        const persist = vi.fn().mockReturnValue(persistence.promise);
        const submission = draft.save(images(oldUrl), persist);
        const failed = expect(submission).rejects.toThrow('Save failed');
        await vi.waitFor(() => expect(persist).toHaveBeenCalledOnce());

        draft.reset();
        draft.createPreview(localFile, 'image');
        expect(deleteFile).not.toHaveBeenCalled();
        persistence.reject(new Error('Save failed'));
        await failed;

        expect(deleteFile).toHaveBeenCalledWith(uploaded.key);
        expect(draft.pendingCount()).toBe(1);
    });

    it('cleans a late upload when the editor is destroyed', async () => {
        const upload = new Subject<UploadResponse>();
        uploadFile.mockReturnValue(upload);
        const url = draft.createPreview(localFile, 'image');
        const persist = vi.fn();
        const submission = draft.save(images(url), persist);
        const cancelled = expect(submission).rejects.toBeInstanceOf(DraftSubmissionCancelledError);
        await vi.waitFor(() => expect(uploadFile).toHaveBeenCalledOnce());

        TestBed.resetTestingModule();
        upload.next(uploaded);
        upload.complete();
        await cancelled;

        expect(persist).not.toHaveBeenCalled();
        expect(deleteFile).toHaveBeenCalledWith(uploaded.key);
        expect(revokeObjectURL.mock.calls).toEqual([[url]]);
    });

    it('preserves the upload error when rollback deletion fails and retries with the retained upload', async () => {
        const saveError = new Error('Save failed');
        deleteFile.mockReturnValue(throwError(() => new Error('Deletion failed')));
        const url = draft.createPreview(localFile, 'image');

        await expect(draft.save(images(url), vi.fn().mockRejectedValue(saveError))).rejects.toBe(saveError);
        expect(logger.error).toHaveBeenCalledOnce();
        await draft.save(images(url), vi.fn().mockResolvedValue(undefined));

        expect(uploadFile).toHaveBeenCalledOnce();
        expect(draft.pendingCount()).toBe(0);
    });

    it('does not upload an image removed while it is being prepared', async () => {
        const compression = deferred<File>();
        compressImage.mockReturnValue(compression.promise);
        const url = draft.createPreview(localFile, 'image');
        const persist = vi.fn();
        const submission = draft.save(images(url), persist);
        const cancelled = expect(submission).rejects.toBeInstanceOf(DraftSubmissionCancelledError);

        draft.retain(new Set());
        compression.resolve(localFile);
        await cancelled;

        expect(uploadFile).not.toHaveBeenCalled();
        expect(persist).not.toHaveBeenCalled();
        expect(draft.pendingCount()).toBe(0);
    });

    it('identifies the file and original cause when an upload fails', async () => {
        const cause = new Error('Upload failed');
        uploadFile.mockReturnValue(throwError(() => cause));
        const url = draft.createPreview(localFile, 'image');

        await expect(draft.save(images(url), vi.fn())).rejects.toBeInstanceOf(DraftFileUploadError);
        expect(deleteFile).not.toHaveBeenCalled();
    });
});

function images(...urls: string[]): ProductDraftAssets {
    return {
        images: urls.map((url, index) => ({ url, type: 'image', isPrimary: index === 0, metadata: { alt: 'Product' } })),
        glb: null,
        usdz: null,
    };
}

function model(url: string, format: 'glb' | 'usdz'): CreateProductAsset {
    return { url, type: 'model_3d', isPrimary: false, metadata: { format } };
}

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
    });
    return { promise, resolve, reject };
}
