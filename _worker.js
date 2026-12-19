// _worker.js

// Docker镜像仓库主机地址
let hub_host = 'registry-1.docker.io';
// Docker认证服务器地址
const auth_url = 'https://auth.docker.io';

let 屏蔽爬虫UA = ['netcraft'];

// 根据主机名选择对应的上游地址
function routeByHosts(host) {
	// 定义路由表
	const routes = {
		// 生产环境
		"quay": "quay.io",
		"gcr": "gcr.io",
		"k8s-gcr": "k8s.gcr.io",
		"k8s": "registry.k8s.io",
		"ghcr": "ghcr.io",
		"cloudsmith": "docker.cloudsmith.io",
		"nvcr": "nvcr.io",

		// 测试环境
		"test": "registry-1.docker.io",
	};

	if (host in routes) return [routes[host], false];
	else return [hub_host, true];
}

/** @type {RequestInit} */
const PREFLIGHT_INIT = {
	// 预检请求配置
	headers: new Headers({
		'access-control-allow-origin': '*', // 允许所有来源
		'access-control-allow-methods': 'GET,POST,PUT,PATCH,TRACE,DELETE,HEAD,OPTIONS', // 允许的HTTP方法
		'access-control-max-age': '1728000', // 预检请求的缓存时间
	}),
}

/**
 * 构造响应
 * @param {any} body 响应体
 * @param {number} status 响应状态码
 * @param {Object<string, string>} headers 响应头
 */
function makeRes(body, status = 200, headers = {}) {
	headers['access-control-allow-origin'] = '*' // 允许所有来源
	return new Response(body, { status, headers }) // 返回新构造的响应
}

/**
 * 构造新的URL对象
 * @param {string} urlStr URL字符串
 * @param {string} base URL base
 */
function newUrl(urlStr, base) {
	try {
		console.log(`Constructing new URL object with path ${urlStr} and base ${base}`);
		return new URL(urlStr, base); // 尝试构造新的URL对象
	} catch (err) {
		console.error(err);
		return null // 构造失败返回null
	}
}

async function nginx() {
	const text = `
	<!DOCTYPE html>
	<html>
	<head>
	<title>Welcome to nginx!</title>
	<style>
		body {
			width: 35em;
			margin: 0 auto;
			font-family: Tahoma, Verdana, Arial, sans-serif;
		}
	</style>
	</head>
	<body>
	<h1>Welcome to nginx!</h1>
	<p>If you see this page, the nginx web server is successfully installed and
	working. Further configuration is required.</p>
	
	<p>For online documentation and support please refer to
	<a href="http://nginx.org/">nginx.org</a>.<br/>
	Commercial support is available at
	<a href="http://nginx.com/">nginx.com</a>.</p>
	
	<p><em>Thank you for using nginx.</em></p>
	</body>
	</html>
	`
	return text;
}

async function searchInterface() {
	const html = `
	<!DOCTYPE html>
	<html>
	<head>
		<title>Docker Hub 镜像搜索</title>
		<link rel="icon" type="image/png" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAA9L0lEQVR42u19eZxcVZX/95x7X+1dvaWzBwIEkATZOiAg0N3suI9arT8VtxFwZlBU9KeOo5VyX0BlcFRQR8V1umZ0VHYCnRZkEVqQJbIkIWRPJ71W1/ruvef3x3tV3YmAgSSI/vrwKaq6ekm9d849y/dswAzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0AzN0Az9PRD9bX1cIWTAGFoVfO7Z3bLL6zwcQPL/D/uEMpk8Dw11NPg4e3a3DIX3ZGBglQNy7m//OjN9ChlRe/azopAV/ns+tJlMn8pk+vbofmSzwkCW/0Y1QJaRXQHkyAHA3HOv74h4i15mXe14qMiBIsYDsyG2G0Sre11h/K5tN562I/hVYeQgfz8aQaira5UaGOgx9XfOPeH6dA2Jo53BS524IyFeEyAExqRI7QFms2pg8NxHASAL4RzI/e0IQEYU8mQBYNEr7z4VaHqvAOfAS7QTawiHn54AYUDIglxlWFiuJzv+zc19J97d0B75Xvu3feKF8+G96Oy80EvTW84jeG8SUA9zdJ6iGEQcdueuk1KNyP2v2K3/2j/4+rWZTJ/K73YvXowCQMgII092Uc/1h1Bs8edFe71QMThTBOA7EDlRFDCfADAABpFSiqJJiCsB4l+jJx/72IZfvmEruvo1pp2cvxnLN41hJx/+3aZI6uB3EWIXMceXMmtYW4FzNQGowVRHAAsAIoCgPZ2GteWdFbPjNXfef95d2axwLjelCV5kApBlYIUAJAvO/f3bWDVdQTrZZv2CA0SgwCAihKdfCBAWEBPAgJCIsDgQmOItBFPcJNUdF2776ak3INuvkftbEQKhTAacz5PtQpemYz/5j8zxjyjVdIiTGoytOAKEGBxwGhAQIAFLqfFSBCJGUcIzqO4o0+bjfv/7129GFlQ3qy8eZykrHHisxAvOfeBK5XX8CECbrY0bkDAYCgQChWadBMQABacfQgIwCEQKTORqY0a0WojUnOvm/OPgxcj1GHT167+FUw+Q5PNkTzvmxrP4uM/d6Xnt3yb2DjFmwlhXcUzERKRAdebX/weAJHwpgVQIedaWTZSaOmRRy5UgkkwuTy8uDRDa6QNO+UmrS7705xxrO9tWRy1IGMQEFoAoYPauah9CFPgDjED3McKvCQLnoBQ4nmJXGfr49quXfxFZ0ciReTGf+lM7fzQvigO/QBx/B5FCzRQtEQggDjhGDeYF7KZAAzytPSUIAaoMWz4yqh76cO2kwvIT70Zfn0Jvr+UXDfNPvWGepI67jSOtZ9vqiAGRImKiOvN3O/mBUATP1BAIqtu+4H1NDLJk/UlDqTlfmHPhPe9DjgyyLy5NkMHUqT9r+U1vTqgl93leyzvElcW6olNMigFmktDvlZD5FLIYU4oxOPZTGiH8nrBIvBBD06boe4J/M/Mi0AAh8xedfPN8Sh94M3RimTXjPhF5jasKTz2xBCefpp1wDp0dDrWCkvB92UVDgJxAa8c6omRyyyu2fefUG6ZHGX9N6urq1wMDPeaEE65It8pLv6Z16t3WGlgxhgBd56OEOFjwRBDZjXWyyxMkUBkQCX0C55wXi/G693tPrn3TpiOIXlEVCP0VNYAw8r324JNumh0wP7nMmYIhYg8kIApPdiDWDeZPPRoiH5740Cmk8AaF94dYQIoJsCQkgtSsaxZetHIB+uD+yoARZTKiBgZ6zBnH/M/x7XTUXRGv6d2+KViRkjAZzWzAZEHkwI17IiA4MNyU4g8P/HTAg2TKF3ASogOVGjSrA/Fw4uDQb/hrCUCWAciSc3+UNs0HXE86tcyZCUPMmgiBV99gOjW0wNTpn6buWaaZg7q2mHIOg78jABM7W3EST8/yEx3fC2zKKv7raMEsA4J8nuy5y6+/MBqdNcDsLfXNqGF2ilmIyYHgQOyEyYLJYepZwmcHkAORBAKC8NBME4Lpal5ErIonOF5MHgYAWLWK/woCIITMCgJ6ueqO7oNOd1p/zBCTBlzDhIMJrALHj2hKpVOo9gXTT34gJNQwB1MCUTcXYACKlVTHDaVnndPxwd//M3I9Btl+9YJavUyfAnKuC93q7OW3fUt5HVc52Li1JUdEmkgcQQzBGUAcEyhgrrEMZ5kcFFxDABQCYUBDG+zqDlJdNwgBCiJNMTg/Oif4bjdeeGeoCwp5MgvOeuA7HOk4x9RGfVbkBcwPbZwQRABxLmAiALj6qQ8Foa4NMM0kME2FhUyN9wItQXWzoawpWkmkvzT7A7ffOJQ75ckANib3Qtj7fL7HnH7kT+fEUot+qlX69Jo/agDHgW4Xp8hjraIMAM5VYVzZMTFr3aQEDr4pOyLFwXkXCEnAekfBQQBBREDhjatjQrACSTFMgiHbK4n6Z3phBaBLNAbILDrj3g9ydPZ7nD9imOGJDRhIGtAxgo4SOAKwpyEAnAisdTA+4PsOYgWiCMyhrecpZ1HC004NIaibk0AQhInE1UDxdMpJ09UAnYll+98XqDt7PUfnl8Xi837p6eShNX/EJwIzK9YqDogPa4pPGVcZsM6/ywOvrvjbd0Z0PApbO4J15MKoTnb5tuwIgfZ2CB1Cqvv/HDqJDgICgSEEkBG4doYfJ6DqIi+8AARetzngjDvPpEj7V51fsHBQIMBLECLNHiJNDC8iUBzYNVIEaIZEPEAzIA5+xUdlwqBYcKjVBKwBVgTXcAinRQ4hUijTMILQVCipTRhKt58x6+N3XbKzl67Yn0hhnfnndP6mW0dn/TdDtfv+eJVJRSM6CeMKNTGTv4GUr6mWH731lgc/UnyaP3M/gJ++7sTfXBP1ms+vmaILjgDBEYOEIXWHT6jhCDtxIGLACqrzFQwLVM35L7AAZBl5uAXn9i8kNecnIiwQRzqpKNpKiGgfXByCPDkGW5iErdUAYwPVphmUiIJam6HntSG2oB3J2Sm0Vg0KIzWMj1hUawIVCcJCaoBD8jSgUfDsAq2hxC9aJFu/0P6h/puGcz2P7g9TUGd+d+evXste+89FbMx3NRPV6ahzxap1Ez/UMnnlL+9+9cPT/YShoQ6aPXuHLM0/IgBwbed8NTj4Xr9YWvVPydTpp2uOLBDxRaCIRCDk4EAgcnASaAUnDG6ExwJZEoVxDk5Hiy+kABC6uhkDZBWtvoYoOZto3KbmaxWhSbitW+GGtsGVSoCEfsC04IREIKMObuM2uIcZtjUN77CFiB15IDoOTqF1ro+d22oYGTGNCCAAhwiiJBSIKeZLHVNgJogBxZvi0tb+HQBdWNYIKmWfqv3O694S8VqucbDC0FDE2prCz8ROfP66+wLG1/P7+XzG5Z8OnxiE6+rq17cM9BTfcPLJv4zopotrfs0KOS0QTEFE3ICKiCQQBgdwCogcHiWpEaIKE9UgDHgBBKCrX2GgxxxwzgOfVN7sHi82apLxquZtm+G2bQfVqmAWiBcJIasQ5QoD1QDo1IFgCCDjZVTvfhz20c1IdB6MxHGLsejwCFJDFWzeVIMJhUhoCjgCT3uEoWVgHkhJbdJwuuOUjs/c96EdvXTZvjIFdeaf0Xn9O7TX+j2CU4pjcK5yj7Wjn7jx3tfcGjBe1NL8CsntccpaSHH+D5oMDLlA7YfOnwrNAFGAEjghKMWQqgEvjgJzo2wna1B+cSMAYMcO0S+E3V/c/duXQTdn401jNl7equzDT8EvlUCaQB4jdPkBF1yQwDVyGQQVeLGhO0uaQRGCK1YwcetDqK3ZhtRZL0XbghZEYoz1G8qo1RzYI0hdm08DkEhRPXEECpxI5aoFy6nmT8/99F3XbfvUSX/aW1PQ2XmfNzCw3D9j+Y3v9nTLd5kjJLYw7vziZ26493NXAAMmk+lTS/OPSO45oJGzZ+8I0C/3n9sJaTAJCwQkoQNIgAM3NCkhMItiBOqlCalEFJli0Y/o2FYAwCOZ/SkAARa3EJfHkZr9/WSTUXrjoKsNDRN7UehEE5RKQHEUgBdwxzmIWIjzYV0ZzpbhXAUiFiANFg7iQRuEhCruobJhJ6o//i1SZx+F+LGLsdgD1q8voVpzYF1nNu3iHO6iDRgkrgZ4TXETTXwHyJ62N6YgOPnL/bNfduO7PG/u95gUjD/2a7+648MrH3jjEwDh6QoznguxcqTIQZENvP7wgzpxjeyAC1KncA5AHFCdKZn0PRIn2yK/uz0QgBXYj+FP1yqFPFn12lfmmhJ8hPrTSuOGRlinZiPadCCiycXw4vOgIq1QXhKsElA6BaXT0F47YpGFiMeXIBE/HJHoQjBFIOKmMtgCOCtAhOF8i/Ff3oOJ2x5GpCmKxYckEE0wjANEhaGiIgjTFEhUh4sDraBctWDQMuvls778ig+gl+zzAYg6O6/yBgZ6zJkn3HB+PHbgf0L8SWN2XHzD3ae+duUDb3yiq6tfBwjg82N+vfgzrpJzPcXQJE6zg+YAHFIk4DpIFKCI4IoPWhxF9cCEFEqAAtZu+tql5TBJsJ8EINOnMNBjDn7H+penpHApPbrKErepyOyl8JILAC8JRwILAwsLBwewC1Q2y9RrEJijiHhzEY8fCu21h0IQGAoRJ7BWSEE4FkHxtodQuOF+RFIxHHRQCpEYwwGNNHJw4qdnDMP8OQmEnHLVCesSzZ9t+/SqIwKUcM/vT2fnVd7g4EX+6Sfc9MZE/NBrjCneheqGk2646/T/qBdmDuxlVVJ33XMnsyjCBMUB0xUJFAs0ueCB4KHIgf0a/JOaMQ4nJV9Afu2BEAZW+ykKEMogj419Ei//8Lff4+FRRssSqyIpEmtDNVVPbUuIYIU6jCUA60KoVwSBbyAWRIx4dD6qpF25stmBwEyKQQoQgYg4TsRc6Y4nGMTc/rpjcagCHnuqBAMXwCb10HB6/QDqeAETnA/Em+JoTl8NyB6bgtDh809bftN5mufka9WRr+64+58+NohBv6urX+f2Uf3B6tk7BAC0oiOJDDQLxLmgDIwYzgVhnxPAioCMoDZbwSxvxchwhWxNg40f1Eru6BZgP1QEBUUNvbb8nRu+4Pmpw6V5gaF4k3KwgCJAKYgK0apQDcu0xI9QPU4HSAWnV7HAOLGTPjnyDuBU0zLt6Qhb8X0ntuzE+KwirHRKe83NXLpzrZu89VHXPjuBgxfFgr/L05NJMpUhqecLCBDFSqqTBi0dp7R99Z49MgWZTJ8aGOgxp54wcLqm1E99f/QtN959wqWDuM9kIXt96qeH0/l8r72w80JPCY4iqULBMbOD4iAfEGiE8KEEumpgT5yFaosnEwWjUByv8fjIvYEDuGLfC0Dg3JB96VnXnsbRuZeYmDKkRYtyIM2BPVYU4vOhAIRfS/ioZ/qIBZosakKy0yRtIuGppbO286Hph+5fnN702XnJ2rkeNi1lf/hQRyNHAJWzjCnknKs+GEk38/ht63n0rift3IUpLJjlwQ/zClNZRdkFHZyCkqGkOmmlKf3ZWV9adShypxs8Qw1+NpvlfL7Xdh1/83Ll6N9Mdfz0/sGenwW2nvB0ZdjPG0rLZgkAos3LDtWKDhKpiGbHmgIzoClAUBVbKA5MALcouNPnojxRkypHwA6rhzbcsR4ihFzQMKL3peoH8lhy7hVRxDq+JToKVysyM03FBPXElJNGAWMY8YVZq0AVaLGoOg+TFLNL2kbVubMH1SHRx249JP74ZUu+evPNRHi6G7sWwMoudH125Jg3v068yCeGf/XEMdQak/mHd2C8Zmi85EN5PA0x3C3NHDiIJLYGSqUTNp2+CpDTkckA+d1NgVAuB+k69qQl2nnngquZVQ++Yrge/+9zy7qqm4Gc0xTpjqmoLvklI6Q0hRVBQfon8P6hBGrSoNozD3ZBEmPrJhzFEqzK47chl3PoXqEBmH0qAF1dq1Q+32te8rrffoIT7UtNacSyIhXY8dD7Dvy3wMY7hPmsegxDYLGwYIx7aSxMj5oPLxzQp6TuG5offeLDesX9P7IA8DVGV9etevbsHZIPYdJA+yyjoaFHaGAgZ/DAwH93Xnjhrworj/zY9p/ct2Lh+3v40IPS7sEnxtiHC5NIU+GhhKlkN5VVVK5cMNw6q6flG3dfPNZL30CfKPROj9kJS5dmPd9f1IKHf/TFAQyYLIRzA/up3rC722EA0ArnMhko2NCFIlAdDJLQt3IE18Qon7EAxUmDiZpjrSyccdcH9n9KkPdNMURWGDl2L3ndzYdRdNYfSRAhZ4gExOGpJxcAFiRTzwHjARIHNg6TKo5Ucw1var3dvLfjdzrhdqzaVvLfNe+Ke9Zns8LLVvdSbz7/l0IoymT6OJ/POIBkcWvunPQJy35yyAdOb99WKNjVG4tKawkFQHatNJqmFYQg0FqIqKxHtx278wM9TyDrdgeIQmCiruP2TxeSBAVe8r5zP96RkoOeALxmI05E6mUjDAlrhBwr0KRFoWcRRs4/AmufLMiQUaT9yhYprD9s+9vPKdZDwH2mATKrQXkIXCx1pY4mY64yYZmZg7L0OooHkAsyVYEp4PCeW1goVFua0NW6Ghcn/tcsjW/W4yX6Ln3tM/8E9BjJdmnac09awjibOjuv8gb/cNFNc266tDt16LzrD37LsYtGJ2t280RVeWq3ErNdKogAISI449CUTvqu5TuAdD9NVOCmGL//WtBWdK1QGIBNYc45yUi8uVgtWwVWQnW4R+CcBF6zMXBNChNnLEJxwsdIyVkv3aRQKa3cFjBfgaY0Ge8rx+/wt9yeUYlZZxtTsGBWogIQxk1z7KTu/KnA5rJYVFJxpBcRPrHof+Rrbd+zS1Nj+qnJ5BdbvtZ/gUiPlWyWKTfwfNSqDA5e5Hced5W3nS5/+PEf3nHGzj9s2viSQ+eoqHbOwu1SZCphlnDXCqLAFEjrrK7mq3//DFHBC9B72B0YzyjzmwJHb8rjr1cIKbJgttClMna8fD4Kc1LYuq0Maxyxb0j7tV8AAPK7Z+r21vHLgg6//1dJ13rAw6xii+BXJKhiciA3rXZTpNHAxCYAL0ptaRyfXof/q/twGG8xFG/Rm4u1Ty7+yv9+VrJdGisGbL36a6/8k2y/Hsj1mJe88pojD73g7N/uVNLy0Prt4nmKBdJACafVD045riQC7TkiqUZGtx+z85+e1hTsv0R6Nsu5XM5lz8we4MU7HhXouHWB+rdCjdSvBUN8i2JzAn/68GmYNIL1GyZFJeJEfnV7+qnHDn3so68rTFf/e60BMn1g5MjZtrkfValZBzhXtVDMwYniEHoluPoJ0xSgO3FGeWEab0zfji+7b2KeP2Qk0qa3FcqfazA/t2+YDwADuR7Tle3Xj1739oeH1615c3siKrNaU+KLCGnelfn1qsqGeSASW4PE44laU/pqQIAVL2Ah6aqAR7Fk4m1NsXicYY1mkGKBZgcdFogSW7Bfw5ZXHg6TjGLnthIgYtmLgWrV3zz20dcV0CdqOvP3TgCywvleuCUX3nEIx5o+5PyCI8Wqoe7D8ixRdfXPICeQlgjcAQlcrH6J91fzqPhktE7obWOF7y26/Df/1mD+PsrJTxeCzqvu8+780Ck3+6NDHz9s8TylPWUt7VaB3PABQieRAWhWUi4YaevoTv/w3veByL5AzSW0YiBnrzj3fVEF+kdnK9BkecoMCLRy0BEgVq1i9Oh5GOs8EKWtRUwWDRQxo1IBl2s/xtPp/70RgMxqEEAiHPsyxVJxISNQRHWQJ0D9ppIwBAeZE0V8LuNj5R/jHyoD2OmSNulF9VChfNuBV153oWQyan8wv1FTcdFyv6tf9E1vfMmXY5Xhaw89eL72rbWNYtOGFpBpZedTAJGrFJ1Lpz+fvuqOQ/Dp083+7ivIdmUVAVKLdbyyKZo42NqKVexYkW3g/ko5eOLAzVFsefXRkIrF9h01ECkHL8F2cvJPh2y57ncQIfT+eRLq+V1ARlQ+T/aQf1rVw/Hm11t/whIHp1/qjGcCOIB8iR1kQRKtbT4+Of59nOI/hJ3U4hKepyZqZsPWmn2zCARL87K/mN/QBKtWuKwI10Z2vrtDVTc1tzaxccZNjwSkocEwrayMCc6IxGIpaUt9Jwhv9nNfQeD8ISr8fhYbOHthkidA/CyYBXG/iqfOXAp/bitGt1RQ8wkMdqRiYGN+PJDLmXryZ98IwFIIMhkFnfqyqKD+zqmpIgswg3SgCZRyUIuSmJss4BND/4nDq+uxU5pEE8SC7VDFvPW079+4I9+bYcrhmR0rEUI2y+jrU+jrC8bASCOK33PK5dzqfJ5u7D1uB9VGzz+gLQYo7cAiDR8gRAob2ArVo3EoVy4Y19bek/75Pe9Drsegf//0FfRlMiqXy8kVr/7XExMR7zRjyk6zUwwDFhukfRWQqFax8yXzsPllS1DeVsTwqIEGCUMpFMbK8VLxxyGS6PaNAGT7NXLkDpr7wTdTsn259YsWBEUMQCGw+SqAJrV28A5MYkGsgI9t+xEW+UMYpxTYOpvQETVc9j9x0vevvaM/26X/IsBDJMjlHHp7LXp7LXJhSwwg6BOFbL/+84a5p6d8b6/t6hd93VlHrGp2xU8tWDhX16xYMDd6Dtw05u/WlqZctWT9ppbPN//k9oPR3W33oymQRFR/LOYpIhhREKgw3ctw0H4NtYSHh84+DqbssHlzDWIBsrAcaSLlu9+s+8CpG9An6pmilufoyAgBcAe+4/sxF4mvAHyBAokExYf1ohtnCZ7n4C1MYK5M4IMbfoY5bgyTqglsazYejeuhYvm247/3P1/qz3bpntzAszJ/yRVXRHfMOi7hihMdXqqpFdEI0UR5zEs2D2/tPW4n1SHaHAARhRUrpJ7seEZT0EOmq79f39Kz5LOn3rruZWOzO141ObrTKE1aBLtUFDfwAgBgIvF9INWUqsVT3wbR2RBh5Pbt6e/N5+1V//CR4+Ke96qaX3Yek3JwqCPqjgBdq+Cus0/AaHMa42snUCo5KE0QJ8y+D1RLVwWfPP+M/9ZzE4DsKoVcj8FH7nwnJduWuOKYJSbVSN4LwTiB5znEFsUxy03in9f9F9r8UUxwElpqolSEisYUtperFxCAbnQ7YODp7X7Yw76zZelZ1bbZP5dUk/a9WBTMQKxmRVBM/PqhDUnmPyixNycnhm/aSrQz+F1RyMDtHvbsIgTh6T2yfMfbR2ML7y4mkoc5v2jBpIJCkel4QL1EFQCRwuSEQUv7Wamf333RJNFV+6OvIOZxNq618m3VamZYETAINSbEJyfx8NFL8dRRh6O2uYCRnTVojyE+WRVPskyO/3Hj7esGIILpyN9emAAhrOi2R116U9JFkh8XWxVRRKIDtS8qSKawFiQPjKDZq+A9a3+BjsoIJikBEoET5RKRKE9U3cde9dNfrHOZjKJnO6m9vRYiPGvMv4VqlfupeVbUWWPEr4oTKEecttH4kX6i6e21VPOPx9rmP9x87SNXzvvv370EvWRBJOh7lnFqRJJZlqdvverU0QPV+BvaE1KwOkIgcbJL1dB02EzqlSpKykVnm1q+0nzNwEFY0W0he28K6qf/J//ngyekopFXV03JaRalWaBZAAXEq2XsmN+BwdNOhButYHhjNahtMQIYBxZFXPWvQL7XYsWqZ/VR+DmdfiIZTbRfoNKzDhCpOugA9IGaqrdPHxBBNEZ4259+jXnFIUxQArAO1pFN6KjaUaze3v2DH31LMhlF+fxfRtNWAGsueUXVG935TioXJ0mroPnNOiFjhCplR8WCwWTBCmhOLdVycSHR/odZ1z9y2Sk/ubY1FCL17P5Av76u55iHF8Yq56fTcTasg5lEJOGpl6nTjzr0zwRrRKLxJj/VHHQbr9p3UUGE1GdjWhGxE8UCZgdSgqgYmFQcvz3zdDhojK4rwtUE7ABYccwRlrGRjc1bhvqCvH+33QcCEJz+Je+7Pi3R+EecLQtFFJEikOJG2NS8KAJOR/CGR2/GIWMbMaESgAV8x+JEUcmKXyj5FwMQLF0q2JOQL0cO/f164p1nrMX42L8illISdD8SMRMxMQMaRAp+TWR81PjOxouJ5ksfnnXo7w+99sEzQWTRJ+qZmDPQ02O6+kXf2bXsVx210X+JNie1U+QgTnaZTSD1v9BQCUomJ4xrae9J/vSe96Onx6Dv+WuBvkyf6s3nbf4tF5+XjkXPqpqK9ViU4qDAU7MgRha/PfU0FNrbUFo3iWoBwfAkQ4CBUypOqNW++eDl5xSD0//suQp+Lqffnzv3AtXUPt9JzQoTQwV1+o4ILfM9UEcSZz16B47e+hjGvCaII1hhGGGXiMR4rGKufMXPr3mwvyurKfccRpj29Fj0iSq/+WVX0ujwKko1KwTF4fV0aZiUJQJDkxNx42OmJGrJNi9+y0HXPXwp9ZJFXx8/sxCQQX+/fuQVR38zPTH0EZVIKqc0ALHTMyeN+oV6fgNOSWnC2XTTF9LX3LkEb+Lnawoos/QRuaqz04tq/WWCk3oLuCYHVoSUKeOeo4/H+oOWwDw1iYlhQTgFB2RFFCJKxseG44Xh7wB/+fTvoQAEp39pti/ldPQSsUUhBYYCoAkWQPtsRuKAFE5c/yBOfuqPGI/synyPIjxaqm2ZLMunJZvl7oEVz7UsWpAJph94xeH3olYpkxcJwo86Q3adjUNEpKladpVK1e1ItFx26K1rLqPQp2jMWvlzQTPo79eb/mH5Zani8LtURNcknlIQMY3pC43+ewcRCdLGxheJxhN+InoVROrVQ8/JFPR3ZRXlcm7u0uP/pT0RO7JmK06RUwoWYKCpNonVBx6Ge47shNsyieFNJnBPnARHwcEqnSTUqt9+9ItnDaMPvCeZSt7T01+IHPRWSqYXOb/shIlFBZWn6WYgvTiFQ7ZtQPcj96DoJcMoleFEwYgSpaJUNPaTvfmrx/OrlxE9nxQqkcN/OVU4/4zH1MR4jhNNiiQs4gmP59TpDDuNQKxEqDY2aoZ06tLjblv7ZRDZrn6oZ9E2Bv39evs/LP9BanSki031YWpp12BN4mDIiQRdTAKpFzsQKxQnLNo7Tk/97O4L0Uv2uZiCbDbL3atW2P9987vnN0cj2Zpfc5ocKwR+bKo6iY1t83DjMT1wwxXsfLICOAlyK+HpZ3hKJsdGeXLHv0OE6kWfeysAhBXdFhde5TlPX+JsVcAgYgcBEIszZi1OoqU0idPv+R2MU7Ci4ZyCEw3jyEVUnEfK1Qf/uOmRawIPdy/Gtmbg0Ceq9N+XXSZjO+9BsknBiQ0Y3/DOUdcHYa0cMbEu7hw2W1TqIz23PvHhAAN4lq6ouhC85aR7ltx27Yk8Nvx5gCapKa2hPRJxFiKGIK4hBczkKmVr0s1fbPvBygVB7UB2j4RgxerVRETSnFBfbY55LQ6+aBYiFiRtBaOpNP7nuPNQKQMja0owJmyjDEAfiIVVkRSxX/rmusvPGcKKVQp7aGKf/QP2CYNI5h30kldQKn2EmLIDCwfNGRYdCyPQEcapv7sLkckaqhSFswQrKnhAC0hRxeHfcgMDBuFosuefG6PAFOTzVo2PvEcqlaoohaAcxu1WphGYg3rk5hHUzh3DZiMnv/Lq2554bR0IelYhEOEHL/9Isfi6oz4R2br1WJoY/qqI3YJkk0K6RSOeZOgIQSkCMYtfg0skW0vptu8h26+xYsVftm1BNGT733X+q9oSkTeV/JKNsFHMgoRUUfEi+NlRr8WoJFB4vAC/KmBxgA0fzgqzp1xhZJh3bPn6nnj+ey4Aj4S1u7HUJVAcNG4w4JxF6ywN2xrDEXcNYtb6LSjqKJwFrGhYUfBF2ZhOqrFy9e63/uzy30g2y737YmgzBVFB8e09D3NhPItEkwoaCuulZlOYLdVrDp1AnJAWyxuHJ9xGxH/w+lVrDh3o6THZZ3PYiIKSrz5RExf0rCn/w7GXxgrrj8Tozjdhcvx7qJbvJ2vHYKyBOJCIwthIxcXipyYWmzNB5J4NhxABYelS6X/HO1rSce+bAiMMQ2AgjhocM65Z9npsjnSg8ngBtTLAQkG8byW0/84pnSD4lcsfv/o1OzP5PbP9fxkJzPQp5Mge8NWB40yyqctWi0KKlV+zSKU1IgekMf+xDTh88BEUYjFoXxq1/uEcZzKK4YtkASC/etm+y5qFUUEp33tZ7E2feD3SzSegVLAgVjTNEgRRHE1VI4MZNd+uL7qWZDLy8/ddf/3JqwGze5XMn5V89SJQ5ytW0DjRKIC+8IHUVf2ziEptHNFNvsDqiWJBWprGmkdGS6U6mPWMuj+rKJcz9773bVe2xWKLhsu+VayV53zUSOE/D3sj1sQWwn98HNUqwJoCxjMgInBEjnSUXWFkC1WH/gMilAeeU6USPYv6V+glO//bj1yNVPsFrjBiYJxWIph3aDMS1RrO+vENaKpUAK2CmrSwR43Z2aQXUeVa4Xfvya84Jajr28ebK0KYuOWa24+utM+5F84yrGECkYRVyHWNQDIVukEYvm/Movnz9RIUv3nzmQf+S1e/6IGePSw6FSHkwcjgWSHWv+j1BzkQc89Fb3zr3FTTjycqxhh4WjuLqihcueiteDB+CNz6cZSrBNKYVqwSpqwhViVblRS3vP+Jr7/syucDR/MzXmQv2XmX9c9yXiTj/BJIKSVKY94BSUSaIjj61j8gMVZCTUfgHGCFYR3DWIJvmHyrULH8+X1++qfDxH2ixt5+6h/VxOjnKZlWcM5hGvMbtbqubgoAcg5RVnrLpu1mzGv+51fd8uRbBnrIZGQPN5IQSQgz213S1CKMrHD4mv4S3NuTGzB3vPucw2fF6Fs1v+QcWZVAEZYE/z7/LfgjHQz3xBiqpVCj7nINBDLimOMsk8Nry5vv+G5Qmt/9nAXy6T9of79GT4+Zf9VD/yxtc/9DCqPGWeiOlMKCw9LouHcdjvqf38HGI1AuHFTIjeDPxiMRrviVB0eOLh2HHJDbb3trhNAH7lx5Na8++8R7JNF0LJUmLUCKwmYTAhomABI0o1IwNsUlojEcM7+5qIc3Lb/h9cc8nhXhHO3fYk8JBgTwDXML+jCO3ZX0vGNHqmSTUlHDrglfmvWPWC0HQG0eR000oKleizCtpZ3gWCzH0kpKW9/8+LdO+q/nO/r26TVAd3cwuC3qvUucDyGiWIQwb1EMybEiDrt1NUwkBgeCJYIVCtwXYfiOIdBUs/ZruVzOoWt/jqQnAfIYvPoiPzI89h6u1QxYg8LuchJMq0wmkOOGVmAQTxaKsqlgmpCe/dOl2b7I6qkk8P6s81KUz9tDdezbs5KxYyd8Me1UUFvRik+1XISHJheA143C1AjsHMg4kJVdNIBYZ5VKKUwO3xEwv+95zz3mp7WtRLLwWwPHI+J1kl90jkjN6/AQbfKw8JY/gUcq8JWGcwwb9KjCBSbAKRVTE9XqxidkfR4A5QZy+3cgc2+vRX+/Hr+o6w80MfEFTjQrcrANY1lPnk+7gXCBM6VZqw0bh0wxku5ctLzzsjyR7bxqcL8Ve8qFnR7lBsyjH3jl/52Tir1ztOqb2XpS/1Efho8nL8a6kXZENo3BCQcCawGyQYRLYcwPCyFRIL8mXCt+eG8/058LwCPBFArnJc+naISs8V066tA0P4H06iG0Dm5BJRGBtYBFyPiwWs2Scqxi8J39wdXXXl3KdmUV9nON3/SooHjH/Z+h0Z1/RDylyYmrn/yG7g1rFoL2NAGJA4T0mic2Gq91zvvO+e4D5w9etNzvvPA+b19/xPuu6vTo6kF/zfvPfldHIvKlYqVoWnhS/YpPwSfpAoxsjSI2VISDBoehK0KYl2wI91oBrFjPa1JSHv/xn75/2j2ZjOzVTiT+M+cv12PmXfXrhPXU61ytDNiaap6lgZpBx/WPoiYM4xgWDOsULBRs8LUIaVXyK7VCbfKawJTghdpZJ0AeuPoinydGL+Cab8FeI4dbHzxCMu3GOgFZgceEiWJNbdk+4hIHLPruy99541mDVy/3u/Zh2fd9F3Z6yy8a9B//4Cve1pJK/GfEFawPUV+2GfrKxOvhP1WBmqhCWAWfMxQACganhGZMQCLC8NiVxyeirvBxiFB+6QrZdxogH3wtXls3N6UXWr9ik0mPorOTSA88CV47grKnYAzBOAVTZ74oGEfOUwmqWbfqizfn1gTLiV7ApYW9vRbZfj1xUfe9mBj/MifSCg62rv5pmilo3NjwZmulacOmCSppRNKnHv6LQw/991MHPt1jOjuv8vZSKkmyXXr51YP+mg+/9p3zm7wfNdOEe8AdyJeULqZfbj0R8U0ToGowDoesCxhvQ0/fhRNTGurfOa3ijMpE7o/XnLk50wvGXt5j3g1rD6ip9Y2IRQUk0jwvidhwCe23PYlaNALrA8YxjCNYFzh/AfSr4aBgID8BQFi14oWYRL6rw7ai26JP1JwHduQwMvwwRROanLNBRBAgZ/UTBqHwGVBO4IPoiSd2uMgR7al5bzzx2gMTn+geHLzID4Y9PPciD8lkFAFCuQHz5EfOu/SQptL3K2LclcVz6YNb30trn+pAeqQAh9AxtWGEYqbQS3YUOoACMWI1JZQt7ngo/vgjVwY9mXuvYXkX9U9k53zlpqREo2cbU6NkyuNYewytt64Hj9RgtQcnBCtTQmCEYRyJkFaFanlyZHL4ZgCy4rmnfJ8j42WXEo1GjI481lz5iqoe33kB1awFwlyBm4YJ1PEBIcACzgWtDDsnfH5qzQ7Xdu5L0nNec9INh6Q/9aZw2IN0dWX3SBAkm+VsV1ZTPm8vP/HEeO1jJ169uKly2W/GD3LvXvdu+s7jZxJv8RGvVoO1Xw1VLw1vv/Hahv2UlsAWIOOgquUPDA5e5E9FQXtHejf1b2Xx3BM5mVyAiUnXvjDNTVtKSN2xDX48CmWDAQRBnsU1xpE7iIt4cVXz/Tu+OZDbls0K035rnmy0Y+PYxZ85kNdv3DKIq/3dTcHIJT13t/7HfV9xs+Z9TMZHDAG6HkphOkAkU3kkTcCGLUVuTUVl3ttOiLmh4s+XPfnVE2Z1jmcH8rlJAOjqyurZs5eFwykC+5vNrqBVq7p5YKDbhdft5PKXdE1Opr7+YHnxMd9cfYK9Z8cRKlpTaOUCrPICuNo6ME2tviFyIOYgkw1qVCWTWKvjrcqvbv/xQ7/sui0TNubsWxXaLxo9ZOb8evVl0jr30lRpzBxySJNu+85jSPRvhqQYwUq+YDtFfSZduK3CpCIpXa7sfP/Xb73wymxXv87thzEp0wYs0mnH/O/5tdqOO+9e/Z61f3YaRAj5PC+5faveuez0QcRSy1AuBCPW6+Fg3SyE07Xr71kjSGmF4186S2isLBu/fg9XJ0YfU1F8Lj1yZ37gqR9WnunzRRioXn78MauHjv3AIxPz3zGwbRl+u2WBZUcqpWoQRbD1jhMVLP4LdDBNbUALi1Edha30gJCOiUNttFbdcuTq4+8dCkrQ941/NaUBuhGAP6xOt7UqWjoinNg4iejvR2FSUbAEU6gbR0gEwgQWBxGool92vvgDwd9a5TCwb5lfX7bQ1fnrWUSJK1jwg9+uft0a4D2M3YcxBdXAWHPlJdXWy353IbzY7SBPYG3I6HCW2jTG16eVeMyYrDo8/sQ4HfPSDpp7/kvtxm/ddTicd81Y+uR/O2bp8l9BKv3WTD4m0YXFJIo4sM07oL2JT44RveZfVjZ1b68ewGtGoyBxrjlSU9CADa0W1d1DG46nqSu0cLlTvS+RKRj6QEo7ZUmZ0vYPrl75qm2ZZJ/KY9+twuWwJIVBJB0/uPVgq3hZzJTQ0uJRpH8H7KSDJQ6w/nq8L/XwT8E47Yii5Pv+ppIdehwAcrncPoz9s5zNBuPWujtve7mi5vsA8+vbBs+8JVyy6J4tKhj98MvvpImxr1KsWcGKCSIBmYoMZBrGLgAsEFGMLSM+Hn90FIkj5qv2zFGuVhy2EHUY6+aPkG67niNz/qSdWVuR6Np1E4nfPzJ8zNfvGTrx9Ds3H8QbhmHTqoSUV2UnAmenQjkOsfx6fD9l5xHm9wViXZD1E2V1zarq+JqbH1x53o/2dsTsMwtAd3egiJqaT0QkGkk2kY3t9InuHIMf03Am8PSdTBMAaYSBIojBivfIDwdylWAq5r4btw7kXC5H7qzjV30oGmm7A+K+uOq+c/8r0Ah/4Wbkgqig6YGHPyljw6spktTkxGKaL7CLc+jCieRGoAlYt7mEjWvHkDhhCTe/5jhliuPOmIKxUnOAioBVkthL+sbHePFRY802m/KsRJRVxgG2kZEMn204Ic25qcEZjZg/GJZN1oGFIdYKjT5FVR6fLB1+8D8DQvmlmX0Oqu0KdpA6mYmQbIsI3TgMs7MGalYQZ8EUjCJnobD4MlhfFrzy4AseBICwNt7t7anPZJZRPt9jzl7+y0XQs78Rjy54zWRp/aW3DfZ8uz6Ne89yBX146ofvqsw+/I73GB2/HWCQc0LBXpWgcSboAghCsXoK2QWT9594cgIQQbp7GUSIJ38zyBSNglSwmBQUVMk5+LrsPwXr2hFR7WDSjbG2cHW/lcJcfohOhQsxhYIR78E4Uwd/cjts4SlrD16ux9JtH9109WFrkRGF3L7fc8jTkj+wRMdqtohbEG4fgVEMayhU9cEGCit1+LduEoIKIDi9cV+e+ny+1561fOWbSS+4Oxad/5piac3Hbr23+6vBTN49Yf6upmDoX0+5CxOjX6V4s4KVQHIdgWzQCUoWUxVFLqgppfBn1qwtYHJrAW1dS9Hee3JwGIwQFFM4rT3cVkOomSGUauvgm+FgbLuoYOR9fftVPZ3rgjUvJAosGrA+bHkHKjseQm3icWsOO1lPxGbfsuknh30zzPTtl6hKh96HdHzjGylj3eJ4UhB5osSytgoX15AghIZqdMtS0P4fLi4UENWcoCalIWBqnu3z8fD78hlHA2ROXfazRdHEoi+zTrxZqySKpTWfuvXes75Un8n7nP/4im6LZaKarlv1qckjRl5J0dRSqRYdCTNEgsqh6RhB3c91ABPBWWDN2iKWGEHr8oOhm5MY+9UgajsL4HhkqlmACAwPAoOK2QIyO6E5CcUpMHsg0pjqPQ/n/EoFTkqwfgGuUgDSKecO6qGSbRurbVp7ASCEpRDsp5yKDstnRdqPmk+K50RjDHXfOGzNQuIKLASGINzgA5ZgioYC15eUkBNC1bry81L2yPLqzArK58kSgLM6b7uIdOwzrGIdIoxKedOnbx086zMh85+fCiQSZARP5XsqHZ/43QWi47cDSsQ5CfctTlUMuT9/VsRwVrBmbQkHVgUdB3ag/R1dmFj5EEoPbQimdEZ0uLghhHURDOP07Sh8Ozpt0ACDiMPVOGH9mrEgraEOORzl1oNcpdKk3ci6i7fddcZT+0v1T5mAfLBKXFm3QKWTHPfh8ECJrKfhXJDrtxIuKw1Vv3PcyP9bYecQheKWNkCoPtN+TxifyYjKIefyebJndt5yytkn3LXKi7Z+GyQdIkC1MvKZWwfPyE5j/vM/Bflgrs+Oz738TkyMXcbRFoXQIQxU8m7AUF0TuLAAMzQH69eVseGxCUB5SL/yeDS/9kTo2c1w1RpcrQoXrmwNstEMkA6EgVRwhMhBxMBZA6kZQAR6zhzQ0ctRbF1iqqVmLaVtP9iw6pSfoKtf7+/9xhodGQIA09KxMD6nFamnxp1sFhYvElx4A3QN15K6cI+PC5cSQWDEg0HkGICuAfqfFcXLZPIMALl8r0U+h7OW33Qk66aPMvTbAI2aKda0SkRMbfTjq+4/44v7hPm7RQUtt9/wqTGOvJKiqWVSLToCcaPHI4wESKb8gKlJpwFYs21rFcVxg7lzo0gcMh9q/iyUH9uM6qNPwQ6NQComdPjUVBWPyC7NJBSNgGfPAs07ANVoO4pjzorxNLudD7frTf+yPtOnkO/e78utG1GAq/kpL6ngra1AygSkOQAi6qCPC8AJBsGSQ2O2MpGq2gpEIr1nHXXpJ28Z6Cl2dt7nvepVnRY5YHUmT8EKtG7J58nm80FP36tffusyQewScertSqWi1dq4A5zTnIj4tdH33zp4xpX7fvAyCfJ9WJPvrc7+YP97XFvsdwQlYoOoYKqQtB4eyjRzQA1fQTMwOWmw7gmDlnQNrW1RRA87AN7iBajtGIPZshN2xxikUARqJgj9COCIByRT4JZWSFMbapRAZdzCDBeFVIxIV0vV4o7/MzjwmlIwoXz/D6GkOgTc3nfXpe3LD71swdc2GFpZ0NLEIcQSNr6E27yDZycEIqJGn5yL6BQbU/hJ7K6z35Gf1rg5nTo7r0q00eIzWMfezhx5jeamiG8nIc7WFEUiAEzN7Hz3yvvO+9F+m7oNoF49O+uj93yeWhZ+XCZHDYE0iTS8dDQyiOFgawkSNeIQNGMKIFbgTNCgmUooJFIKkbgH1iowHTUD8g3EBAsdrWXUfEatJKgVfNiiCdWLMspLaVPZcv6GW076Mbr6NfbXtT+TBmAPmn0BNteC8a6OpnVDBxF/oMmckLAQBenDoA5bccUvu4hufmvxxFsPPkfM1ST0qJWxipKWZsv2JYzYSQLq0hxfTByBb0swZswSSJRORCB2rGZ2vHnlfefdtF+ZP80UzM6vWDG05A3nUSx9jFQmLQmpXdFB2jVxFObo6xoRQtBMEAtMjBsUxgw01RDRgNYMFe7mFgvYqsBUfJiqg5hwy58iiCNfea2eLW/68oaVLyzzdxEAiqsqlxxo1EE0NyyuhK2cdUCLiSl0c4QgQas+ERGIq37JKZU6ySM+yboKyHkgjiNCXrgUrApjy05cWeqxkNYt2triWqnufMPKB179x/3O/GmmYHU+V5v3gdP/0erE3USayZlgLswufQS7ooSNDqRpoSIAqHCcjLVA2RfAWpDYhvloFKaCQSoQImfFKK/FM5Vtv9iw8oSPhsy3eAGpUQ9AyXiBShYoTnX41LOv4Wb6QNlLmA8UZnFMzjGcY3GO4MBsTNnV/JK11glEwdia8/2S8f1JY23NBYgIGCCrdFpX/YmBSuHRU25+wZhfjwoCgGjr17v+gMmdn6VIsxJHtr6zphEVWExbdBFGBdNmhddPRr1pOAz0wBysd2YVoH/1WZTBPWXAkVG6WUttdNAfufd8ZIUx0L1vnN3nJADh8gBHxY00UYXYsEQF9Z0+U6NRGjvqhCDCEAl3VgmRFWoIgQQyjmDEhpCQqGA3OLNzsCBFSqe0qY5fPXbvJWcNrH7XtvrunRfy4uumYGjT5Z9DYcedFElrWLF1lS/TwkHaraysIQj1xFKjETX09EOBkPD3nAMa4wzEWaVTWmxxjStvfvXWwYtK+6rA47kLQNgA6rfax6RYroGJBZgm5lNVtXUVWN8CEtRWEkItQE44fB1wfvp9EJA4gVG6SUHUZK2684KVg10XDeI+AwS7d/CCEwkegSD/31ZGtp+PSmkMHCWx4nbBBqY/psO5T2MqxO3+Xv1GhFrEWKs4ocSUNnNpzSs23H7e1rAP0+GvQOHYc6GxpTdvNCSPUjIGOJLp9m7X66RQA4TC4cI9NaB6qAsJ8wWhuYAIrAiL57VpMeV7rL/j5bcNnv3dTEZUIGC5v8rFB1qAHDJODX3/rHUo7jyfRDGJduJCwCNMFE33A3ZnPE3/Xr15o/7AlFCIc4ZVSjlb3eKXN5y77revfgJ7Wda9T3yArv5VCpRzNW1udi0xiC9B7UcYB9T/27WMKPALXFjo4OqmIVhaTBAiERYnYpmSHsFzfm3kM8PuklNvu/+1DwbpXHrBbd4zo4Sit3/75de6ws4PkZfS4tiKlaDDqD6+WqQRBSDsLZg6KNIwC1MCE6CIIfN9VmktpryWqk+evmngnIefbzvXPheAgXCObGlJ5QelxKSjxrrmcMqGq+c7po3PxK5jneuRQuhRiDhYhqc8bvHE+nfWzPBpK+877VODg3/w9/E+vX2lCQyyooe+c/zX7MTWT3AkpQGGs0HD6VTdAO0KFjUwA5oaUOKmtfE6EThnlG7xxJ+8z4z+qXt9/3mPvRiYPxUF5MhlMn1q+7KXPUIo/0CnWoLBSJhankDTjr+EHG8ECo2efHEQZwiKPJ3W4uxW6w+/79bBE0/97f3n3RXuzqV9uU9vnwtBRtTQd5d/HoVtFzG0ZZ1ksWIgkMa+I1dPGU9zCF2Y9w+BI3ECcc4Cili3aFMd+Xlx/bWnb/79GzbtTS/fvkcCpxVhILsCJ9713ZbI2BGDnjQtNq7gQ1ijoRLqP16HiIJuFQlLhJkiilUM1kzuFOdfXZOnrrjrwbcPAYQsHL9oGf9nRQkBGDP3/9zZhfisq5VuOkwqYxBrbRADE02hgzQVLQROn5CDgwizTpPUygXxC/+6aeXx35iKAV8892GXzF3QzUOua/lvjiTMvk5z0wG+GYdATFCrUnf+GoGhYvKIVQyAhTWTT0Ls930a/d6d979uS73A40Wn7veoQCFQ0c1d32+JH3B8jijyXlKJiFSLgPEdXFAONWUWBOSEiTwmToBMBc5UfmHLw5/YOtDzaNC/D/lrhHp7LADTheDEo7+1IKaO+iLIe6NSidiUga+bBYa4KqzztwPmDpJK3rOD197y4EeKQYGHhJ0rL64Lfm5C0Nfw0Dt6bz9aq9b3k+NXgWOzCbqh/qlu740BTHknOblF/PGrNq08eWC6ML0YL5GePlcvDXV9ylHXHUYq3kOijwWoOSgCshNQWK2Bh2q1yQfueOhVo4179vfA+N1S2MiA6wxcmLmxzbh5L2PrH28lcjA5p0lgxJq1itQfXHHsnq0DPcHE8qwwciv+umHu3lx4dg8XIWQyfSqI6YXw90pZYWT2cIxMRtQzLZz+m9AAu105d3UFZeOzZwc754eGVlHw9Q6pr2jF/zcUaoTwHmB2t+zy+u9K+83QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3QDM3Q3wr9P+C5/r2wwyrsAAAAAElFTkSuQmCC">
		<meta charset="UTF-8">
		<meta name="viewport" content="width=device-width, initial-scale=1.0">
		<style>
		:root {
			--github-color: rgb(27,86,198);
			--github-bg-color: #ffffff;
			--primary-color: #0066ff;
			--primary-dark: #0052cc;
			--gradient-start: #1a90ff;
			--gradient-end: #003eb3;
			--text-color: #ffffff;
			--shadow-color: rgba(0,0,0,0.1);
			--transition-time: 0.3s;
		}
		
		* {
			box-sizing: border-box;
			margin: 0;
			padding: 0;
		}

		body {
			font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
			display: flex;
			flex-direction: column;
			justify-content: center;
			align-items: center;
			min-height: 100vh;
			margin: 0;
			background: linear-gradient(135deg, var(--gradient-start) 0%, var(--gradient-end) 100%);
			padding: 20px;
			color: var(--text-color);
			overflow-x: hidden;
		}

		.container {
			text-align: center;
			width: 100%;
			max-width: 800px;
			padding: 20px;
			margin: 0 auto;
			display: flex;
			flex-direction: column;
			justify-content: center;
			min-height: 60vh;
			animation: fadeIn 0.8s ease-out;
		}

		@keyframes fadeIn {
			from { opacity: 0; transform: translateY(20px); }
			to { opacity: 1; transform: translateY(0); }
		}

		.github-corner {
			position: fixed;
			top: 0;
			right: 0;
			z-index: 999;
			transition: transform var(--transition-time) ease;
		}
		
		.github-corner:hover {
			transform: scale(1.08);
		}

		.github-corner svg {
			fill: var(--github-bg-color);
			color: var(--github-color);
			position: absolute;
			top: 0;
			border: 0;
			right: 0;
			width: 80px;
			height: 80px;
			filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.2));
		}

		.logo {
			margin-bottom: 20px;
			transition: transform var(--transition-time) ease;
			animation: float 6s ease-in-out infinite;
		}
		
		@keyframes float {
			0%, 100% { transform: translateY(0); }
			50% { transform: translateY(-10px); }
		}
		
		.logo:hover {
			transform: scale(1.08) rotate(5deg);
		}
		
		.logo svg {
			filter: drop-shadow(0 5px 15px rgba(0, 0, 0, 0.2));
		}
		
		.title {
			color: var(--text-color);
			font-size: 2.3em;
			margin-bottom: 10px;
			text-shadow: 0 2px 10px rgba(0, 0, 0, 0.2);
			font-weight: 700;
			letter-spacing: -0.5px;
			animation: slideInFromTop 0.5s ease-out 0.2s both;
		}
		
		@keyframes slideInFromTop {
			from { opacity: 0; transform: translateY(-20px); }
			to { opacity: 1; transform: translateY(0); }
		}
		
		.subtitle {
			color: rgba(255, 255, 255, 0.9);
			font-size: 1.1em;
			margin-bottom: 25px;
			max-width: 600px;
			margin-left: auto;
			margin-right: auto;
			line-height: 1.4;
			animation: slideInFromTop 0.5s ease-out 0.4s both;
		}
		
		.search-container {
			display: flex;
			align-items: stretch;
			width: 100%;
			max-width: 600px;
			margin: 0 auto;
			height: 55px;
			position: relative;
			animation: slideInFromBottom 0.5s ease-out 0.6s both;
			box-shadow: 0 10px 25px rgba(0, 0, 0, 0.15);
			border-radius: 12px;
			overflow: hidden;
		}
		
		@keyframes slideInFromBottom {
			from { opacity: 0; transform: translateY(20px); }
			to { opacity: 1; transform: translateY(0); }
		}
		
		#search-input {
			flex: 1;
			padding: 0 20px;
			font-size: 16px;
			border: none;
			outline: none;
			transition: all var(--transition-time) ease;
			height: 100%;
		}
		
		#search-input:focus {
			padding-left: 25px;
		}
		
		#search-button {
			width: 60px;
			background-color: var(--primary-color);
			border: none;
			cursor: pointer;
			transition: all var(--transition-time) ease;
			height: 100%;
			display: flex;
			align-items: center;
			justify-content: center;
			position: relative;
		}
		
		#search-button svg {
			transition: transform 0.3s ease;
			stroke: white;
		}
		
		#search-button:hover {
			background-color: var(--primary-dark);
		}
		
		#search-button:hover svg {
			transform: translateX(2px);
		}
		
		#search-button:active svg {
			transform: translateX(4px);
		}
		
		.tips {
			color: rgba(255, 255, 255, 0.8);
			margin-top: 20px;
			font-size: 0.9em;
			animation: fadeIn 0.5s ease-out 0.8s both;
			transition: transform var(--transition-time) ease;
		}
		
		.tips:hover {
			transform: translateY(-2px);
		}
		
		@media (max-width: 768px) {
			.container {
				padding: 20px 15px;
				min-height: 60vh;
			}
			
			.title {
				font-size: 2em;
			}
			
			.subtitle {
				font-size: 1em;
				margin-bottom: 20px;
			}
			
			.search-container {
				height: 50px;
			}
		}
		
		@media (max-width: 480px) {
			.container {
				padding: 15px 10px;
				min-height: 60vh;
			}
			
			.github-corner svg {
				width: 60px;
				height: 60px;
			}
			
			.search-container {
				height: 45px;
			}
			
			#search-input {
				padding: 0 15px;
			}
			
			#search-button {
				width: 50px;
			}
			
			#search-button svg {
				width: 18px;
				height: 18px;
			}
			
			.title {
				font-size: 1.7em;
				margin-bottom: 8px;
			}
			
			.subtitle {
				font-size: 0.95em;
				margin-bottom: 18px;
			}
		}
		</style>
	</head>
	<body>
		<a href="https://github.com/MinimaxFlora/CF-Workers-docker.io" target="_blank" class="github-corner" aria-label="View source on Github">
			<svg viewBox="0 0 250 250" aria-hidden="true">
				<path d="M0,0 L115,115 L130,115 L142,142 L250,250 L250,0 Z"></path>
				<path d="M128.3,109.0 C113.8,99.7 119.0,89.6 119.0,89.6 C122.0,82.7 120.5,78.6 120.5,78.6 C119.2,72.0 123.4,76.3 123.4,76.3 C127.3,80.9 125.5,87.3 125.5,87.3 C122.9,97.6 130.6,101.9 134.4,103.2" fill="currentColor" style="transform-origin: 130px 106px;" class="octo-arm"></path>
				<path d="M115.0,115.0 C114.9,115.1 118.7,116.5 119.8,115.4 L133.7,101.6 C136.9,99.2 139.9,98.4 142.2,98.6 C133.8,88.0 127.5,74.4 143.8,58.0 C148.5,53.4 154.0,51.2 159.7,51.0 C160.3,49.4 163.2,43.6 171.4,40.1 C171.4,40.1 176.1,42.5 178.8,56.2 C183.1,58.6 187.2,61.8 190.9,65.4 C194.5,69.0 197.7,73.2 200.1,77.6 C213.8,80.2 216.3,84.9 216.3,84.9 C212.7,93.1 206.9,96.0 205.4,96.6 C205.1,102.4 203.0,107.8 198.3,112.5 C181.9,128.9 168.3,122.5 157.7,114.1 C157.9,116.9 156.7,120.9 152.7,124.9 L141.0,136.5 C139.8,137.7 141.6,141.9 141.8,141.8 Z" fill="currentColor" class="octo-body"></path>
			</svg>
		</a>
		<div class="container">
			<div class="logo">
				<img src="data:image/png;base64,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" alt="探索无限 Logo" width="150">
			</div>
			<h1 class="title">Docker Hub 镜像搜索</h1>
			<p class="subtitle">快速查找、下载和部署 Docker 容器镜像</p>
			<div class="search-container">
				<input type="text" id="search-input" placeholder="输入关键词搜索镜像，如: nginx, mysql, redis...">
				<button id="search-button" title="搜索">
					<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
						<path d="M13 5l7 7-7 7M5 5l7 7-7 7" stroke-linecap="round" stroke-linejoin="round"></path>
					</svg>
				</button>
			</div>
			<p class="tips">基于 Cloudflare Workers / Pages 构建，利用全球边缘网络实现毫秒级响应。</p>
		</div>
		<script>
		function performSearch() {
			const query = document.getElementById('search-input').value;
			if (query) {
				window.location.href = '/search?q=' + encodeURIComponent(query);
			}
		}
	
		document.getElementById('search-button').addEventListener('click', performSearch);
		document.getElementById('search-input').addEventListener('keypress', function(event) {
			if (event.key === 'Enter') {
				performSearch();
			}
		});

		// 添加焦点在搜索框
		window.addEventListener('load', function() {
			document.getElementById('search-input').focus();
		});
		</script>
	</body>
	</html>
	`;
	return html;
}

export default {
	async fetch(request, env, ctx) {
		const getReqHeader = (key) => request.headers.get(key); // 获取请求头

		let url = new URL(request.url); // 解析请求URL
		const userAgentHeader = request.headers.get('User-Agent');
		const userAgent = userAgentHeader ? userAgentHeader.toLowerCase() : "null";
		if (env.UA) 屏蔽爬虫UA = 屏蔽爬虫UA.concat(await ADD(env.UA));
		const workers_url = `https://${url.hostname}`;

		// 获取请求参数中的 ns
		const ns = url.searchParams.get('ns');
		const hostname = url.searchParams.get('hubhost') || url.hostname;
		const hostTop = hostname.split('.')[0]; // 获取主机名的第一部分

		let checkHost; // 在这里定义 checkHost 变量
		// 如果存在 ns 参数，优先使用它来确定 hub_host
		if (ns) {
			if (ns === 'docker.io') {
				hub_host = 'registry-1.docker.io'; // 设置上游地址为 registry-1.docker.io
			} else {
				hub_host = ns; // 直接使用 ns 作为 hub_host
			}
		} else {
			checkHost = routeByHosts(hostTop);
			hub_host = checkHost[0]; // 获取上游地址
		}

		const fakePage = checkHost ? checkHost[1] : false; // 确保 fakePage 不为 undefined
		console.log(`域名头部: ${hostTop} 反代地址: ${hub_host} searchInterface: ${fakePage}`);
		// 更改请求的主机名
		url.hostname = hub_host;
		const hubParams = ['/v1/search', '/v1/repositories'];
		if (屏蔽爬虫UA.some(fxxk => userAgent.includes(fxxk)) && 屏蔽爬虫UA.length > 0) {
			// 首页改成一个nginx伪装页
			return new Response(await nginx(), {
				headers: {
					'Content-Type': 'text/html; charset=UTF-8',
				},
			});
		} else if ((userAgent && userAgent.includes('mozilla')) || hubParams.some(param => url.pathname.includes(param))) {
			if (url.pathname == '/') {
				if (env.URL302) {
					return Response.redirect(env.URL302, 302);
				} else if (env.URL) {
					if (env.URL.toLowerCase() == 'nginx') {
						//首页改成一个nginx伪装页
						return new Response(await nginx(), {
							headers: {
								'Content-Type': 'text/html; charset=UTF-8',
							},
						});
					} else return fetch(new Request(env.URL, request));
				} else	{
					if (fakePage) return new Response(await searchInterface(), {
						headers: {
							'Content-Type': 'text/html; charset=UTF-8',
						},
					});
				}
			} else {
				// 新增逻辑：/v1/ 路径特殊处理
				if (url.pathname.startsWith('/v1/')) {
					url.hostname = 'index.docker.io';
				} else if (fakePage) {
					url.hostname = 'hub.docker.com';
				}
				if (url.searchParams.get('q')?.includes('library/') && url.searchParams.get('q') != 'library/') {
					const search = url.searchParams.get('q');
					url.searchParams.set('q', search.replace('library/', ''));
				}
				const newRequest = new Request(url, request);
				return fetch(newRequest);
			}
		}

		// 修改包含 %2F 和 %3A 的请求
		if (!/%2F/.test(url.search) && /%3A/.test(url.toString())) {
			let modifiedUrl = url.toString().replace(/%3A(?=.*?&)/, '%3Alibrary%2F');
			url = new URL(modifiedUrl);
			console.log(`handle_url: ${url}`);
		}

		// 处理token请求
		if (url.pathname.includes('/token')) {
			let token_parameter = {
				headers: {
					'Host': 'auth.docker.io',
					'User-Agent': getReqHeader("User-Agent"),
					'Accept': getReqHeader("Accept"),
					'Accept-Language': getReqHeader("Accept-Language"),
					'Accept-Encoding': getReqHeader("Accept-Encoding"),
					'Connection': 'keep-alive',
					'Cache-Control': 'max-age=0'
				}
			};
			let token_url = auth_url + url.pathname + url.search;
			return fetch(new Request(token_url, request), token_parameter);
		}

		// 修改 /v2/ 请求路径
		if (hub_host == 'registry-1.docker.io' && /^\/v2\/[^/]+\/[^/]+\/[^/]+$/.test(url.pathname) && !/^\/v2\/library/.test(url.pathname)) {
			//url.pathname = url.pathname.replace(/\/v2\//, '/v2/library/');
			url.pathname = '/v2/library/' + url.pathname.split('/v2/')[1];
			console.log(`modified_url: ${url.pathname}`);
		}

		// 新增：/v2/、/manifests/、/blobs/、/tags/ 先获取token再请求
		if (
			url.pathname.startsWith('/v2/') &&
			(
				url.pathname.includes('/manifests/') ||
				url.pathname.includes('/blobs/') ||
				url.pathname.includes('/tags/')
				|| url.pathname.endsWith('/tags/list')
			)
		) {
			// 提取镜像名
			let repo = '';
			const v2Match = url.pathname.match(/^\/v2\/(.+?)(?:\/(manifests|blobs|tags)\/)/);
			if (v2Match) {
				repo = v2Match[1];
			}
			if (repo) {
				const tokenUrl = `${auth_url}/token?service=registry.docker.io&scope=repository:${repo}:pull`;
				const tokenRes = await fetch(tokenUrl, {
					headers: {
						'User-Agent': getReqHeader("User-Agent"),
						'Accept': getReqHeader("Accept"),
						'Accept-Language': getReqHeader("Accept-Language"),
						'Accept-Encoding': getReqHeader("Accept-Encoding"),
						'Connection': 'keep-alive',
						'Cache-Control': 'max-age=0'
					}
				});
				const tokenData = await tokenRes.json();
				const token = tokenData.token;
				let parameter = {
					headers: {
						'Host': hub_host,
						'User-Agent': getReqHeader("User-Agent"),
						'Accept': getReqHeader("Accept"),
						'Accept-Language': getReqHeader("Accept-Language"),
						'Accept-Encoding': getReqHeader("Accept-Encoding"),
						'Connection': 'keep-alive',
						'Cache-Control': 'max-age=0',
						'Authorization': `Bearer ${token}`
					},
					cacheTtl: 3600
				};
				if (request.headers.has("X-Amz-Content-Sha256")) {
					parameter.headers['X-Amz-Content-Sha256'] = getReqHeader("X-Amz-Content-Sha256");
				}
				let original_response = await fetch(new Request(url, request), parameter);
				let original_response_clone = original_response.clone();
				let original_text = original_response_clone.body;
				let response_headers = original_response.headers;
				let new_response_headers = new Headers(response_headers);
				let status = original_response.status;
				if (new_response_headers.get("Www-Authenticate")) {
					let auth = new_response_headers.get("Www-Authenticate");
					let re = new RegExp(auth_url, 'g');
					new_response_headers.set("Www-Authenticate", response_headers.get("Www-Authenticate").replace(re, workers_url));
				}
				if (new_response_headers.get("Location")) {
					const location = new_response_headers.get("Location");
					console.info(`Found redirection location, redirecting to ${location}`);
					return httpHandler(request, location, hub_host);
				}
				let response = new Response(original_text, {
					status,
					headers: new_response_headers
				});
				return response;
			}
		}

		// 构造请求参数
		let parameter = {
			headers: {
				'Host': hub_host,
				'User-Agent': getReqHeader("User-Agent"),
				'Accept': getReqHeader("Accept"),
				'Accept-Language': getReqHeader("Accept-Language"),
				'Accept-Encoding': getReqHeader("Accept-Encoding"),
				'Connection': 'keep-alive',
				'Cache-Control': 'max-age=0'
			},
			cacheTtl: 3600 // 缓存时间
		};

		// 添加Authorization头
		if (request.headers.has("Authorization")) {
			parameter.headers.Authorization = getReqHeader("Authorization");
		}

		// 添加可能存在字段X-Amz-Content-Sha256
		if (request.headers.has("X-Amz-Content-Sha256")) {
			parameter.headers['X-Amz-Content-Sha256'] = getReqHeader("X-Amz-Content-Sha256");
		}

		// 发起请求并处理响应
		let original_response = await fetch(new Request(url, request), parameter);
		let original_response_clone = original_response.clone();
		let original_text = original_response_clone.body;
		let response_headers = original_response.headers;
		let new_response_headers = new Headers(response_headers);
		let status = original_response.status;

		// 修改 Www-Authenticate 头
		if (new_response_headers.get("Www-Authenticate")) {
			let auth = new_response_headers.get("Www-Authenticate");
			let re = new RegExp(auth_url, 'g');
			new_response_headers.set("Www-Authenticate", response_headers.get("Www-Authenticate").replace(re, workers_url));
		}

		// 处理重定向
		if (new_response_headers.get("Location")) {
			const location = new_response_headers.get("Location");
			console.info(`Found redirection location, redirecting to ${location}`);
			return httpHandler(request, location, hub_host);
		}

		// 返回修改后的响应
		let response = new Response(original_text, {
			status,
			headers: new_response_headers
		});
		return response;
	}
};

/**
 * 处理HTTP请求
 * @param {Request} req 请求对象
 * @param {string} pathname 请求路径
 * @param {string} baseHost 基地址
 */
function httpHandler(req, pathname, baseHost) {
	const reqHdrRaw = req.headers;

	// 处理预检请求
	if (req.method === 'OPTIONS' &&
		reqHdrRaw.has('access-control-request-headers')
	) {
		return new Response(null, PREFLIGHT_INIT);
	}

	let rawLen = '';

	const reqHdrNew = new Headers(reqHdrRaw);

	reqHdrNew.delete("Authorization"); // 修复s3错误

	const refer = reqHdrNew.get('referer');

	let urlStr = pathname;

	const urlObj = newUrl(urlStr, 'https://' + baseHost);

	/** @type {RequestInit} */
	const reqInit = {
		method: req.method,
		headers: reqHdrNew,
		redirect: 'follow',
		body: req.body
	};
	return proxy(urlObj, reqInit, rawLen);
}

/**
 * 代理请求
 * @param {URL} urlObj URL对象
 * @param {RequestInit} reqInit 请求初始化对象
 * @param {string} rawLen 原始长度
 */
async function proxy(urlObj, reqInit, rawLen) {
	const res = await fetch(urlObj.href, reqInit);
	const resHdrOld = res.headers;
	const resHdrNew = new Headers(resHdrOld);

	// 验证长度
	if (rawLen) {
		const newLen = resHdrOld.get('content-length') || '';
		const badLen = (rawLen !== newLen);

		if (badLen) {
			return makeRes(res.body, 400, {
				'--error': `bad len: ${newLen}, except: ${rawLen}`,
				'access-control-expose-headers': '--error',
			});
		}
	}
	const status = res.status;
	resHdrNew.set('access-control-expose-headers', '*');
	resHdrNew.set('access-control-allow-origin', '*');
	resHdrNew.set('Cache-Control', 'max-age=1500');

	// 删除不必要的头
	resHdrNew.delete('content-security-policy');
	resHdrNew.delete('content-security-policy-report-only');
	resHdrNew.delete('clear-site-data');

	return new Response(res.body, {
		status,
		headers: resHdrNew
	});
}

async function ADD(envadd) {
	var addtext = envadd.replace(/[	 |"'\r\n]+/g, ',').replace(/,+/g, ',');	// 将空格、双引号、单引号和换行符替换为逗号
	if (addtext.charAt(0) == ',') addtext = addtext.slice(1);
	if (addtext.charAt(addtext.length - 1) == ',') addtext = addtext.slice(0, addtext.length - 1);
	const add = addtext.split(',');
	return add;
}
