const crypto = require('crypto');
const express = require('express');
const router = express.Router();

const STATE_COOKIE = 'google_oauth_state';
const STATE_TTL_MS = 10 * 60 * 1000;
const STATE_COOKIE_OPTIONS = {httpOnly: true, sameSite: 'lax', path: '/google/authenticate'};

const getOperatorPassword = () => process.env.GOOGLE_OAUTH_OPERATOR_PASSWORD;

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();
const safeEqual = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));
const sign = (payload) => crypto
	.createHmac('sha256', getOperatorPassword())
	.update(`google-oauth-state:${payload}`)
	.digest('hex');

const requireOperator = (req, res, next) => {
	const password = getOperatorPassword();
	if (!password) {
		return res.status(503).send('GOOGLE_OAUTH_OPERATOR_PASSWORD is not configured');
	}
	const [scheme, encoded] = (req.get('authorization') || '').split(' ');
	if (scheme === 'Basic' && encoded) {
		const decoded = Buffer.from(encoded, 'base64').toString();
		const separator = decoded.indexOf(':');
		if (separator !== -1 && safeEqual(decoded.slice(separator + 1), password)) {
			return next();
		}
	}
	res.set('WWW-Authenticate', 'Basic realm="Google calendar connection"');
	res.status(401).end();
};

const issueState = (res) => {
	const state = crypto.randomBytes(32).toString('hex');
	const payload = `${state}.${Date.now() + STATE_TTL_MS}`;
	res.cookie(STATE_COOKIE, `${payload}.${sign(payload)}`, Object.assign({maxAge: STATE_TTL_MS}, STATE_COOKIE_OPTIONS));
	return state;
};

const isExpectedState = (req) => {
	const cookie = req.cookies[STATE_COOKIE];
	const {state} = req.query;
	if (!getOperatorPassword() || typeof cookie !== 'string' || typeof state !== 'string') {
		return false;
	}
	const [expectedState, expires, signature] = cookie.split('.');
	if (!expectedState || !expires || !signature) {
		return false;
	}
	return safeEqual(signature, sign(`${expectedState}.${expires}`)) &&
		Number(expires) > Date.now() &&
		safeEqual(state, expectedState);
};

router.get('/authenticate', requireOperator, async (req, res) => {
	try {
		const state = issueState(res);
		const oauthUrl = await App.Services.Google.OAuth.authenticate({state});
		res.redirect(oauthUrl);
	} catch(error) {
		res.status(500).json(error.stack);
	}
});
router.get('/authenticate/redirect', async (req, res) => {
	const expected = isExpectedState(req);
	res.clearCookie(STATE_COOKIE, STATE_COOKIE_OPTIONS);
	if (!expected) {
		return res.status(403).send('invalid or expired OAuth state');
	}
	try {
		await App.Services.Google.OAuth.redirect({code: req.query.code});
		res.status(200).end();
	} catch(error) {
		res.status(500).json(error.stack);
	}
});
module.exports = router;
