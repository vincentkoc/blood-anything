![La mascota roja de Blood conecta un cable enorme a un panel de conexiones iluminado.](../assets/signal-check.jpg)

# Blood Anything

Identifica las funciones que merece la pena migrar a [Blood](https://github.com/anomalyco/blood) y comprueba que el código nativo se comporta igual que el programa al que sustituye.

[![Node.js 24+](../assets/node.svg)](../../package.json) [![Blood 0.0.19](../assets/blood.svg)](https://github.com/anomalyco/blood/releases/tag/v0.0.19) [![Patrocina a vincentkoc](../assets/sponsor.svg)](https://github.com/sponsors/vincentkoc)

[English](../../README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **Español** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md)

## Instala la herramienta y analiza tu proyecto

Con **Node.js 24+** y Git, ejecuta estos comandos en el directorio de tu proyecto:

```sh
npm install -g github:vincentkoc/blood-anything#v0.1.0
blood-anything plan .
```

npm instala la herramienta de línea de comandos desde GitHub. `plan` lee el código fuente sin ejecutarlo ni modificar los archivos. No necesitas compilador, modelo ni cuenta. Fíjate en las etiquetas `automatic` (hay un borrador disponible), `needs_types` (proporciona una firma o ejemplos) y `manual` (aporta tu propia implementación).

[Instalación local](../install.md#install-in-a-project) · [Homebrew](../install.md#install-with-homebrew) · [Configuración del agente](../agents.md) · [npx](../install.md#run-without-a-checkout) · [skills.sh](https://www.skills.sh/vincentkoc/blood-anything/blood-anything)

## ¿Qué funciones conviene migrar primero?

Analiza el rendimiento de una ejecución representativa de tu caso de uso. Para una prueba de rendimiento en Python en el archivo `bench.py`:

```sh
blood-anything worth-it . bench.py
```

`worth-it` ejecuta el script y ordena las funciones según el tiempo que se dedica a ejecutar cada una de ellas y las funciones a las que llama. La estimación de la mejora de rendimiento supone que ese tiempo se reduce a cero. Si una función consume el 2 % del tiempo de ejecución, incluso una migración perfecta solo te ahorrará un 2 % como máximo. [Mide el rendimiento con una carga de trabajo](../rollout.md#choose-and-record) antes de reescribir el código.

## ¿Se comporta igual el código nativo?

En Python, `html.escape` convierte `&amp;` en `&amp;amp;`. Una versión migrada que intenta conservar las entidades existentes cambia el resultado sin avisar. La [implementación en Blood](../../examples/escape/port.blood) también debe conservar los caracteres Unicode y respetar la opción `quote`.

```python
html.escape("<a href='猫'>", quote=False)
# "&lt;a href='猫'&gt;"
```

Comparamos la versión migrada y compilada con la [biblioteca estándar de Python](../../examples/escape/escape.py) en seis llamadas registradas, 200 entradas nuevas y 200 variaciones. Los resultados coincidieron en los **406** casos. [Ejecuta la comparación](../gate.md#freeze-properties) con Python 3.11+, [Blood 0.0.19 y Clang 16+](../install.md#install-a-compiler-for-the-node-cli).

Una verificación satisfactoria solo cubre las entradas probadas. Nunca redirige las llamadas a la nueva versión. **Ejecuta solo código de confianza.** El análisis de rendimiento, el registro de llamadas y la verificación ejecutan código sin un entorno aislado. Mantén privados tus espacios de trabajo.

## Próximos pasos

- **Tu propia función:** [Consulta la sintaxis admitida](../conversion.md) para Python, JavaScript, TypeScript, Ruby, Go y Rust. [Corrige una migración fallida](../first-port.md) o aporta tu propia implementación en Blood.
- **Una aplicación:** [Crea la interfaz de línea de comandos de una tienda](../projects.md) a partir de dos funciones o [compara el comportamiento de las interfaces de línea de comandos y HTTP](../apps.md) con los casos de referencia registrados.
- **Un agente de programación:** [Instala la habilidad del proyecto](../install.md#add-a-skill-to-one-project) o [conecta un cliente MCP de solo lectura](../agents.md).
- **Antes de cambiar de versión:** [Pon a prueba una migración que haya superado la verificación](../verifier.md) y luego [compara las llamadas en tiempo real y vuelve a la versión anterior](../rollout.md).

[Todas las guías](../README.md) · [Referencia de comandos](../commands.md) · [Cómo contribuir](https://github.com/vincentkoc/blood-anything/blob/main/CONTRIBUTING.md)

Este proyecto se inspira en [rust-anything](https://github.com/erkamyaman/rust-anything), [lean-anything](https://github.com/saviorand/lean-anything) y la [retrospectiva sobre el verificador de Mojo](https://github.com/msaelices/mojo-anything/blob/main/docs/lessons-from-rust-anything.md). Es independiente y no está afiliado a los autores de Blood.

Publicado bajo la licencia [MIT](../../LICENSE). Consulta el [registro de cambios](../../CHANGELOG.md) y el [procedimiento de publicación](../releasing.md).
