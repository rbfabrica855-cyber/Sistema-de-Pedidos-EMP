const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('./jwtSecret');

const checkToken=(req,res,next)=> {
    if(!req.headers['authorization']){
        return res.status(401).json({
            error:'Debes incluir la cabecera con el token'
        })
    }
    const token = req.headers['authorization'];
    let payload;
    try{
        payload = jwt.verify(token, getJwtSecret());
        req.userId = payload.paciente_id;
        req.userRol = payload.paciente_rol;
        req.userSucursal = payload.paciente_sucursal || '';
        req.userNombre = payload.paciente_nombre || '';
    }catch(error){
        return res.status(401).json({error:'El token no es correcto'});
    }
    next();
}
module.exports={checkToken};