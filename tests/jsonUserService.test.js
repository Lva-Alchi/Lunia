const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

function createService(t, databaseContents = JSON.stringify({ users: [] })) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lunia-json-service-'));
    const serviceDir = path.join(root, 'src', 'database', 'services');
    const utilsDir = path.join(root, 'src', 'utils');
    fs.mkdirSync(serviceDir, { recursive: true });
    fs.mkdirSync(utilsDir, { recursive: true });
    fs.copyFileSync(
        path.join(__dirname, '..', 'src', 'database', 'services', 'jsonUserService.js'),
        path.join(serviceDir, 'jsonUserService.js')
    );
    fs.copyFileSync(
        path.join(__dirname, '..', 'src', 'utils', 'idGenerator.js'),
        path.join(utilsDir, 'idGenerator.js')
    );

    const databasePath = path.join(root, 'database.json');
    fs.writeFileSync(databasePath, databaseContents);
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));

    return {
        service: require(path.join(serviceDir, 'jsonUserService.js')),
        databasePath
    };
}

test('createUser preserves an unreadable database instead of replacing it', async (t) => {
    const original = '{broken-json';
    const { service, databasePath } = createService(t, original);

    await assert.rejects(service.createUser(1001, 'fixture'));
    assert.equal(fs.readFileSync(databasePath, 'utf8'), original);
});

test('concurrent registrations both remain in the JSON database', async (t) => {
    const { service, databasePath } = createService(t);

    await Promise.all([
        service.createUser(1001, 'first'),
        service.createUser(1002, 'second')
    ]);

    const users = JSON.parse(fs.readFileSync(databasePath, 'utf8')).users;
    assert.deepEqual(users.map((user) => user.telegramId).sort(), ['1001', '1002']);
});

test('duplicate concurrent registration does not create two records for one Telegram user', async (t) => {
    const { service, databasePath } = createService(t);

    await Promise.all([
        service.createUser(1001, 'same-user'),
        service.createUser(1001, 'same-user')
    ]);

    const users = JSON.parse(fs.readFileSync(databasePath, 'utf8')).users;
    assert.equal(users.filter((user) => user.telegramId === '1001').length, 1);
});

test('concurrent quota spending cannot consume the same last quota twice', async (t) => {
    const { service, databasePath } = createService(t);
    await service.createUser(1001, 'fixture');
    await service.updateUser(1001, { limitQuota: 1 });

    const results = await Promise.all([
        service.changeQuota(1001, -1),
        service.changeQuota(1001, -1)
    ]);

    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(JSON.parse(fs.readFileSync(databasePath, 'utf8')).users[0].limitQuota, 0);
});
