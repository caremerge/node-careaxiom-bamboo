const assert = require('assert');
const http = require('http');
const app = require('../app');

const READ_TOKEN = 'test-read-token';
const REFRESH_TOKEN = 'test-refresh-token';

const readRoutes = [
	{path: '/birthdays/employees', service: 'getBirthdayEmployees'},
	{path: '/anniversaries/employees', service: 'getAnniversaryEmployees'},
	{path: '/who-is-out/employees', service: 'getWhoIsOutEmployees'}
];
const refreshRoutes = [
	{path: '/birthdays', service: 'storeBirthdayFeed'},
	{path: '/anniversaries', service: 'storeAnniversaryFeed'},
	{path: '/who-is-out', service: 'storeWhoIsOutFeed'},
	{path: '/employees', service: 'updateEmployeeDirectory'}
];

describe('routes', () => {
	let server;
	let port;
	let calls;
	let originals;

	let request = (method, path, token) => {
		return new Promise((resolve, reject) => {
			let headers = token ? {Authorization: 'Bearer ' + token} : {};
			let req = http.request({host: '127.0.0.1', port, method, path, headers}, (res) => {
				let body = '';
				res.on('data', (chunk) => {body += chunk;});
				res.on('end', () => resolve({status: res.statusCode, body}));
			});
			req.on('error', reject);
			req.end();
		});
	};

	before((done) => {
		server = http.createServer(app).listen(0, '127.0.0.1', () => {
			port = server.address().port;
			done();
		});
	});

	after((done) => {
		server.close(done);
	});

	beforeEach(() => {
		process.env.API_READ_TOKEN = READ_TOKEN;
		process.env.API_REFRESH_TOKEN = REFRESH_TOKEN;
		calls = [];
		originals = {};
		readRoutes.concat(refreshRoutes).forEach(({service}) => {
			originals[service] = App.Services[service];
			App.Services[service] = (args) => {
				calls.push({service, args});
				return Promise.resolve([{name: 'Jane Doe'}]);
			};
		});
	});

	afterEach(() => {
		Object.assign(App.Services, originals);
		delete process.env.API_READ_TOKEN;
		delete process.env.API_REFRESH_TOKEN;
	});

	readRoutes.forEach(({path, service}) => {
		describe('GET ' + path, () => {
			let url = path + '?date=20%2F08%2F2017';

			it('returns 401 without a token', async () => {
				let res = await request('GET', url);
				assert.strictEqual(res.status, 401);
				assert.deepStrictEqual(calls, []);
			});

			it('returns 401 with an invalid token', async () => {
				let res = await request('GET', url, 'not-the-token');
				assert.strictEqual(res.status, 401);
				assert.deepStrictEqual(calls, []);
			});

			it('returns 401 with the refresh token', async () => {
				let res = await request('GET', url, REFRESH_TOKEN);
				assert.strictEqual(res.status, 401);
				assert.deepStrictEqual(calls, []);
			});

			it('returns 401 when no read token is configured', async () => {
				delete process.env.API_READ_TOKEN;
				let res = await request('GET', url, 'undefined');
				assert.strictEqual(res.status, 401);
				assert.deepStrictEqual(calls, []);
			});

			it('returns employees with the read token', async () => {
				let res = await request('GET', url, READ_TOKEN);
				assert.strictEqual(res.status, 200);
				assert.deepStrictEqual(JSON.parse(res.body), [{name: 'Jane Doe'}]);
				assert.deepStrictEqual(calls, [{service, args: {date: '20/08/2017'}}]);
			});
		});
	});

	refreshRoutes.forEach(({path, service}) => {
		describe('POST ' + path, () => {
			it('returns 401 without a token', async () => {
				let res = await request('POST', path);
				assert.strictEqual(res.status, 401);
				assert.deepStrictEqual(calls, []);
			});

			it('returns 401 with the read token', async () => {
				let res = await request('POST', path, READ_TOKEN);
				assert.strictEqual(res.status, 401);
				assert.deepStrictEqual(calls, []);
			});

			it('returns 401 when no refresh token is configured', async () => {
				delete process.env.API_REFRESH_TOKEN;
				let res = await request('POST', path, 'undefined');
				assert.strictEqual(res.status, 401);
				assert.deepStrictEqual(calls, []);
			});

			it('refreshes with the refresh token', async () => {
				let res = await request('POST', path, REFRESH_TOKEN);
				assert.strictEqual(res.status, 201);
				assert.deepStrictEqual(calls.map((call) => call.service), [service]);
			});
		});
	});
});
