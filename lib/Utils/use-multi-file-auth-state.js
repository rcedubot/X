import { mkdir, readFile, rename, stat, unlink, writeFile } from 'fs/promises';
import { join } from 'path';
import { proto } from '../../WAProto/index.js';
import { initAuthCreds } from './auth-utils.js';
import { BufferJSON } from './generics.js';

/**
 * stores the full authentication state in a single folder.
 * Far more efficient than singlefileauthstate
 *
 * Again, I wouldn't endorse this for any production level use other than perhaps a bot.
 * Would recommend writing an auth state for use with a proper SQL or No-SQL DB
 * */
export const useMultiFileAuthState = async (folder) => {
    const fixFileName = (file) => file?.replace(/\//g, '__')?.replace(/:/g, '-');
    const filePath = (file) => join(folder, fixFileName(file));

    const writeData = async (data, file) => {
        const p = filePath(file);
        const tmp = p + '.tmp';
        const payload = JSON.stringify(data, BufferJSON.replacer);
        await writeFile(tmp, payload);
        try {
            await rename(tmp, p);
        }
        catch {
            await writeFile(p, payload);
            await unlink(tmp).catch(() => { });
        }
    };

    const readData = async (file) => {
        try {
            const raw = await readFile(filePath(file), { encoding: 'utf-8' });
            try {
                const parsed = JSON.parse(raw, BufferJSON.reviver);
                if (parsed && typeof parsed === 'object' && '__checksum' in parsed && 'data' in parsed) {
                    return parsed.data;
                }
                return parsed;
            }
            catch (e) {
                // corrupt file — remove so a fresh state/key can be recreated
                console.warn(`[baileys-zero] auth file corrupt, removing: ${file}`, e?.message || e);
                await unlink(filePath(file)).catch(() => { });
                return null;
            }
        }
        catch {
            return null;
        }
    };

    const removeData = async (file) => {
        await unlink(filePath(file)).catch(() => { });
    };

    const folderInfo = await stat(folder).catch(() => undefined);
    if (folderInfo) {
        if (!folderInfo.isDirectory()) {
            throw new Error(`found something that is not a directory at ${folder}, either delete it or specify a different location`);
        }
    }
    else {
        await mkdir(folder, { recursive: true });
    }

    const creds = (await readData('creds.json')) || initAuthCreds();
    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(ids.map(async (id) => {
                        let value = await readData(`${type}-${id}.json`);
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    }));
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const file = `${category}-${id}.json`;
                            tasks.push(value ? writeData(value, file) : removeData(file));
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: async () => {
            return writeData(creds, 'creds.json');
        }
    };
};
//# sourceMappingURL=use-multi-file-auth-state.js.map