const assert = require('assert');
const http = require('http');
const {URL} = require('url');
const test = require('node:test');
const AWS = require('aws-sdk');
const {OAuth2Client} = require('google-auth-library/lib/auth/oauth2client');

process.env.NODE_ENV = 'test';
process.env.AWS_BUCKET = 'test-bucket';
process.env.GOOGLE_OAUTH_OPERATOR_PASSWORD = 'test-operator-password';

const CREDENTIALS_KEY = 'careaxiom-bamboo/credentials.json';
const CLIENT_SECRET_KEY = 'careaxiom-bamboo/client-secret.json';
const STORED_CREDENTIALS = {access_token: 'stored-access', refresh_token: 'stored-refresh'};

let objects;
let exchangedCodes;

AWS.S3 = function S3() {
	return {
		getObject: ({Key}) => ({promise: async () => ({Body: objects.get(Key)})}),
		putObject: ({Key, Body}) => ({promise: async () => objects.set(Key, Body)})
	};
};
OAuth2Client.prototype.getToken = function(code, callback) {
	exchangedCodes.push(code);
	callback(null, {access_token: `access-for-${code}`, refresh_token: `refresh-for-${code}`});
};

const app = require('../app');

const storedCredentials = () => JSON.parse(objects.get(CREDENTIALS_KEY));
const operatorAuth = (password = process.env.GOOGLE_OAUTH_OPERATOR_PASSWORD) =>
	`Basic ${Buffer.from(`operator:${password}`).toString('base64')}`;

const request = (server, path, headers = {}) => new Promise((resolve, reject) => {
	const {port} = server.address();
	http.get({host: '127.0.0.1', port, path, headers}, (res) => {
		res.resume();
		res.on('end', () => resolve(res));
	}).on('error', reject);
});

const callbackPath = (code, state) => `/google/authenticate/redirect?code=${code}&state=${state}`;

const startConsent = async (server) => {
	const res = await request(server, '/google/authenticate', {Authorization: operatorAuth()});
	assert.strictEqual(res.statusCode, 302);
	const location = new URL(res.headers.location);
	const cookie = res.headers['set-cookie'][0].split(';')[0];
	return {location, state: location.searchParams.get('state'), cookie};
};

const withServer = (fn) => async () => {
	objects = new Map([
		[CLIENT_SECRET_KEY, JSON.stringify({web: {
			client_id: 'test-client-id',
			client_secret: 'test-client-secret',
			redirect_uris: ['http://127.0.0.1/google/authenticate/redirect']
		}})],
		[CREDENTIALS_KEY, JSON.stringify(STORED_CREDENTIALS)]
	]);
	exchangedCodes = [];
	const server = http.createServer(app).listen(0, '127.0.0.1');
	await new Promise((resolve) => server.once('listening', resolve));
	try {
		await fn(server);
	} finally {
		await new Promise((resolve) => server.close(resolve));
	}
};

test('starting Google consent requires the operator password', withServer(async (server) => {
	assert.strictEqual((await request(server, '/google/authenticate')).statusCode, 401);
	const wrong = await request(server, '/google/authenticate', {Authorization: operatorAuth('wrong')});
	assert.strictEqual(wrong.statusCode, 401);
}));

test('operator consent stores the token for a callback with the issued state', withServer(async (server) => {
	const {location, state, cookie} = await startConsent(server);
	assert.strictEqual(location.searchParams.get('access_type'), 'offline');
	assert.strictEqual(location.searchParams.get('scope'), 'https://www.googleapis.com/auth/calendar.events');
	assert.ok(state);

	const res = await request(server, callbackPath('operator-code', state), {Cookie: cookie});
	assert.strictEqual(res.statusCode, 200);
	assert.deepStrictEqual(exchangedCodes, ['operator-code']);
	assert.strictEqual(storedCredentials().refresh_token, 'refresh-for-operator-code');
}));

test('callback without an issued state does not exchange the code or replace credentials', withServer(async (server) => {
	const responses = [
		await request(server, '/google/authenticate/redirect?code=other-code'),
		await request(server, callbackPath('other-code', 'chosen-state')),
		await request(server, callbackPath('other-code', 'chosen-state'), {
			Cookie: `google_oauth_state=chosen-state.${Date.now() + 60000}.unsigned`
		})
	];
	responses.forEach((res) => assert.strictEqual(res.statusCode, 403));
	assert.deepStrictEqual(exchangedCodes, []);
	assert.deepStrictEqual(storedCredentials(), STORED_CREDENTIALS);
}));

test('callback state must match the state issued to the operator', withServer(async (server) => {
	const {cookie} = await startConsent(server);
	const res = await request(server, callbackPath('other-code', 'chosen-state'), {Cookie: cookie});
	assert.strictEqual(res.statusCode, 403);
	assert.deepStrictEqual(exchangedCodes, []);
	assert.deepStrictEqual(storedCredentials(), STORED_CREDENTIALS);
}));

test('expired consent state is rejected', withServer(async (server) => {
	const {state, cookie} = await startConsent(server);
	const now = Date.now;
	Date.now = () => now() + 11 * 60 * 1000;
	try {
		const res = await request(server, callbackPath('operator-code', state), {Cookie: cookie});
		assert.strictEqual(res.statusCode, 403);
	} finally {
		Date.now = now;
	}
	assert.deepStrictEqual(exchangedCodes, []);
	assert.deepStrictEqual(storedCredentials(), STORED_CREDENTIALS);
}));
