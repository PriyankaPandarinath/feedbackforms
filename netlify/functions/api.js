const serverless = require('serverless-http');
const app = require('../../server');

const expressHandler = serverless(app, {
  binary: ['image/png', 'image/jpeg', 'image/svg+xml', 'application/pdf', 'application/zip', 'application/octet-stream']
});

exports.handler = async (event, context) => {
  if (context) {
    context.callbackWaitsForEmptyEventLoop = false;
  }
  return expressHandler(event, context);
};
