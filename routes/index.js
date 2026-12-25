var express = require('express');
var router = express.Router();
var {requireToken} = require('../middlewares/authenticate');
var requireRead = requireToken('API_READ_TOKEN');
var requireRefresh = requireToken('API_REFRESH_TOKEN');
/* GET home page. */
router.get('/', (req, res) => {
	res.render('index', { title: 'Careaxiom Bamboo HR integration Services' });
});
router.post('/birthdays', requireRefresh, (req, res, next) => {
	return App.Services.storeBirthdayFeed()
		.then(() => {res.status(201).end();})
		.catch(next);
});
router.get('/birthdays/employees', requireRead, (req, res, next) => {
	let date = req.query.date;
	if (!date) {
		throw new Error('date not specified');
	}
	return App.Services.getBirthdayEmployees({date})
		.then((result) => {res.json(result);})
		.catch(next);
});
router.post('/anniversaries', requireRefresh, (req, res, next) => {
	return App.Services.storeAnniversaryFeed()
	.then(() => {res.status(201).end();})
	.catch(next);
});
router.get('/anniversaries/employees', requireRead, (req, res, next) => {
	let date = req.query.date;
	if (!date) {
		throw new Error('date not specified');
	}
	return App.Services.getAnniversaryEmployees({date})
	.then((result) => {res.json(result);})
	.catch(next);
});
router.post('/who-is-out', requireRefresh, (req, res, next) => {
	return App.Services.storeWhoIsOutFeed()
	.then(() => {res.status(201).end();})
	.catch(next);
});
router.get('/who-is-out/employees', requireRead, (req, res, next) => {
	let date = req.query.date;
	if (!date) {
		throw new Error('date not specified');
	}
	return App.Services.getWhoIsOutEmployees({date})
	.then((result) => {res.json(result);})
	.catch(next);
});
router.post('/employees', requireRefresh, (req, res, next) => {
	return App.Services.updateEmployeeDirectory()
	.then(() => {res.status(201).end();})
	.catch(next);
});
router.use('/google', require('./oauth'));
module.exports = router;
