const crypto = require('crypto');

let _digest = (value) => crypto.createHash('sha256').update(value).digest();

let _bearerToken = (req) => {
	let header = req.get('Authorization') || '';
	let match = /^Bearer\s+(\S+)\s*$/i.exec(header);
	return match ? match[1] : null;
};

// Rejects the request unless it carries `Authorization: Bearer <token>` matching
// the value of the named environment variable. An unset variable rejects everything.
module.exports.requireToken = (envName) => {
	return (req, res, next) => {
		let expected = process.env[envName];
		let provided = _bearerToken(req);
		if (expected && provided && crypto.timingSafeEqual(_digest(provided), _digest(expected))) {
			return next();
		}
		res.set('WWW-Authenticate', 'Bearer');
		res.status(401).json({error: 'unauthorized'});
	};
};
