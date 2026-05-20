import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

export function errorHandler(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  request.log.error(error, 'request error');

  const statusCode = error.statusCode || 500;
  reply.status(statusCode).send({
    errors: [{
      message: statusCode >= 500 ? 'Internal server error' : error.message,
      ...(error.validation ? { field: error.validation[0]?.instancePath } : {}),
    }],
  });
}
